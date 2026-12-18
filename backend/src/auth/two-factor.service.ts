import { Router, type Response } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { recordNotification } from "../notifications/service.js";
import { authenticator } from "otplib";
import QRCode from "qrcode";
import { z } from "zod";
import { prisma } from "../db.js";
import {
  hashToken,
  hashRecovery,
  encryptSecret,
  decryptSecret,
  verifyPassword,
} from "../security.js";
import { AuthError, asyncRoute, authLimiter, getCookie, mfaCookie } from "./http.js";
import {
  lockUser,
  currentUser,
  requireAuth,
  clearPending,
  createSession,
  publishSession,
  revokeSessions,
  type Transaction,
} from "./session.service.js";

export const twoFactor = Router();
const otp = z
  .string()
  .trim()
  .regex(/^\d{6}$/);
function verifyOtp(secret: string | null, code: string) {
  if (!secret || !authenticator.check(code, decryptSecret(secret)))
    throw new AuthError("CODE_INVALID", 401);
}
// Run Argon2 before taking the user lock. Check that the credential is still current under lock.
async function reauthenticate(res: Response, password: string) {
  const hash = currentUser(res).passwordHash;
  if (hash && !(await verifyPassword(hash, password)))
    throw new AuthError("INVALID_CREDENTIALS", 401);
  return hash;
}

async function securityContext(tx: Transaction, res: Response, verifiedHash?: string | null) {
  const user = await lockUser(tx, currentUser(res).id);
  const session = await tx.session.findFirst({
    where: {
      id: res.locals.sessionId,
      userId: user.id,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (!session) throw new AuthError("UNAUTHORIZED", 401);
  if (verifiedHash !== undefined && verifiedHash !== user.passwordHash)
    throw new AuthError("REAUTH_REQUIRED", 401);
  if (verifiedHash === null && Date.now() - session.createdAt.getTime() > 300000)
    throw new AuthError("REAUTH_REQUIRED", 401);
  return user;
}
const password = z.string().max(128).default("");
twoFactor.post(
  "/setup",
  authLimiter,
  requireAuth,
  asyncRoute(async (req, res) => {
    const verifiedHash = await reauthenticate(res, password.parse(req.body.password));
    const secret = authenticator.generateSecret();
    const email = await prisma.$transaction(async (tx) => {
      const user = await securityContext(tx, res, verifiedHash);
      if (user.twoFactorEnabled) throw new AuthError("TWO_FACTOR_ENABLED", 409);
      await tx.user.update({
        where: { id: user.id },
        data: {
          pendingSecret: encryptSecret(secret),
          pendingSessionId: res.locals.sessionId,
          pendingUntil: new Date(Date.now() + 600000),
        },
      });
      return user.email;
    });
    const provisioningUri = authenticator.keyuri(email, "FinSight AI", secret);
    res.json({ data: { provisioningUri, qrCodeDataUrl: await QRCode.toDataURL(provisioningUri) } });
  }),
);
twoFactor.post(
  "/enroll",
  authLimiter,
  requireAuth,
  asyncRoute(async (req, res) => {
    const code = otp.parse(req.body.code);
    const recoveryCodes = Array.from({ length: 10 }, () =>
      randomBytes(5).toString("hex").toUpperCase(),
    );
    await prisma.$transaction(async (tx) => {
      const user = await securityContext(tx, res);
      if (
        user.twoFactorEnabled ||
        user.pendingSessionId !== res.locals.sessionId ||
        !user.pendingUntil ||
        user.pendingUntil <= new Date()
      )
        throw new AuthError("CHALLENGE_INVALID");
      verifyOtp(user.pendingSecret, code);
      await tx.user.update({
        where: { id: user.id },
        data: {
          ...clearPending,
          twoFactorEnabled: true,
          twoFactorSecretEncrypted: user.pendingSecret,
          recoveryCodes: {
            deleteMany: {},
            create: recoveryCodes.map((value) => ({ codeHash: hashRecovery(value) })),
          },
        },
      });
      await revokeSessions(tx, user.id, res.locals.sessionId);
      await recordNotification(tx, user.id, "mfaEnabled", randomUUID());
    });
    res.json({ data: { enabled: true, recoveryCodes } });
  }),
);
async function verifyLoginCode(
  tx: Transaction,
  userId: string,
  secret: string | null,
  code: string,
) {
  if (code.length === 6) return verifyOtp(secret, code);
  const result = await tx.twoFactorRecoveryCode.updateMany({
    where: { userId, codeHash: hashRecovery(code), usedAt: null },
    data: { usedAt: new Date() },
  });
  if (result.count !== 1) throw new AuthError("CODE_INVALID", 401);
}
twoFactor.post(
  "/verify",
  authLimiter,
  asyncRoute(async (req, res) => {
    const code = otp
      .or(
        z
          .string()
          .trim()
          .regex(/^[a-f\d]{10}$/i),
      )
      .parse(req.body.code);
    const token = getCookie(req, mfaCookie);
    if (!token) throw new AuthError("CHALLENGE_INVALID", 401);
    const session = await prisma.$transaction(async (tx) => {
      const challenge = await tx.mfaLoginChallenge.findUnique({
        where: { tokenHash: hashToken(token) },
      });
      if (!challenge) throw new AuthError("CHALLENGE_INVALID", 401);
      const user = await lockUser(tx, challenge.userId);
      const consumed = await tx.mfaLoginChallenge.updateMany({
        where: { id: challenge.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (!user.twoFactorEnabled || !user.twoFactorSecretEncrypted || consumed.count !== 1)
        throw new AuthError("CHALLENGE_INVALID", 401);
      await verifyLoginCode(tx, user.id, user.twoFactorSecretEncrypted, code);
      return createSession(tx, user);
    });
    res.json({ data: publishSession(res, session) });
  }),
);
twoFactor.post(
  "/disable",
  authLimiter,
  requireAuth,
  asyncRoute(async (req, res) => {
    const body = z.object({ password, code: otp }).parse(req.body);
    const verifiedHash = await reauthenticate(res, body.password);
    await prisma.$transaction(async (tx) => {
      const user = await securityContext(tx, res, verifiedHash);
      if (!user.twoFactorEnabled) throw new AuthError("CHALLENGE_INVALID");
      verifyOtp(user.twoFactorSecretEncrypted, body.code);
      await tx.user.update({
        where: { id: user.id },
        data: {
          ...clearPending,
          twoFactorEnabled: false,
          twoFactorSecretEncrypted: null,
          recoveryCodes: { deleteMany: {} },
        },
      });
      await revokeSessions(tx, user.id, res.locals.sessionId);
      await recordNotification(tx, user.id, "mfaDisabled", randomUUID());
    });
    res.json({ data: { enabled: false } });
  }),
);
