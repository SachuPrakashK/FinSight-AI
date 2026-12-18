import express from "express";
import { notificationData, recordNotification } from "../notifications/service.js";

import { prisma } from "../db.js";
import { hashToken, hashPassword, verifyPassword } from "../security.js";

import {
  AuthError,
  asyncRoute,
  authLimiter,
  sessionCookie,
  csrfCookie,
  getCookie,
  cookieOptions,
  mfaCookie,
} from "./http.js";
import {
  lockUser,
  userResponse,
  requireAuth,
  currentUser,
  signIn,
  revokeSessions,
  clearPending,
} from "./session.service.js";
import { twoFactor } from "./two-factor.service.js";
import { google } from "./oauth.service.js";
import { sendLink } from "./email.service.js";
import { credentials, registration, resetPassword, linkToken } from "./auth.validation.js";
export const auth = express.Router();
auth.use("/2fa", twoFactor);
auth.use("/google", google);
auth.post(
  "/register",
  authLimiter,
  asyncRoute(async (request, response) => {
    const body = registration.parse(request.body);
    if (await prisma.user.findUnique({ where: { email: body.email } }))
      return response.status(409).json({
        error: { code: "EMAIL_IN_USE", message: "An account with this email already exists." },
      });
    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email,
        passwordHash: await hashPassword(body.password),
        preferredLanguage: body.language,
        preference: { create: { language: body.language } },
        notifications: {
          create: notificationData("registered", "signup"),
        },
      },
    });

    const { sent, developmentEmailPreview } = await sendLink(user, "verify-email");
    return response.status(201).json({
      data: { user: userResponse(user), verificationEmailSent: sent, developmentEmailPreview },
    });
  }),
);
auth.post(
  "/login",
  authLimiter,
  asyncRoute(async (request, response) => {
    const body = credentials.parse(request.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    const valid = user?.passwordHash
      ? await verifyPassword(user.passwordHash, body.password)
      : false;
    if (!user || !valid || user.deletedAt || user.deactivatedAt)
      return response.status(401).json({
        error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." },
      });

    response.json({ data: await signIn(user, response) });
  }),
);
auth.post(
  ["/logout", "/logout-all"],
  requireAuth,
  asyncRoute(async (req, res) => {
    const id = currentUser(res).id;
    await prisma.$transaction(async (tx) => {
      await lockUser(tx, id);
      if (req.path === "/logout-all") {
        await revokeSessions(tx, id);
        await tx.user.update({ where: { id }, data: clearPending });
      } else {
        await tx.session.update({
          where: { id: res.locals.sessionId },
          data: { revokedAt: new Date() },
        });
      }
    });
    for (const cookie of [sessionCookie, csrfCookie, mfaCookie])
      res.clearCookie(cookie, cookieOptions);
    res.json({ data: { loggedOut: true } });
  }),
);
auth.get("/me", requireAuth, (_request, response) =>
  response.json({ data: { user: userResponse(currentUser(response)) } }),
);
auth.get("/csrf", requireAuth, (request, response) =>
  response.json({ data: { token: getCookie(request, csrfCookie) ?? "" } }),
);

auth.post(
  ["/forgot-password", "/resend-verification"],
  authLimiter,
  asyncRoute(async (req, res) => {
    const { email } = credentials.pick({ email: true }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    const reset = req.path === "/forgot-password";
    let developmentEmailPreview;
    if (user && !user.deletedAt && !user.deactivatedAt && (reset || !user.emailVerifiedAt)) {
      const result = await sendLink(user, reset ? "reset-password" : "verify-email");
      developmentEmailPreview = result.developmentEmailPreview;
    }
    res.json({ data: { accepted: true, developmentEmailPreview } });
  }),
);

auth.post(
  "/verify-email",
  authLimiter,
  asyncRoute(async (req, res) => {
    const tokenHash = hashToken(linkToken.parse(req.body.token));
    await prisma.$transaction(async (tx) => {
      const record = await tx.emailVerificationToken.findUnique({ where: { tokenHash } });
      if (!record) throw new AuthError("TOKEN_INVALID");
      await lockUser(tx, record.userId);
      const consumed = await tx.emailVerificationToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (!consumed.count) throw new AuthError("TOKEN_INVALID");
      await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
      await recordNotification(tx, record.userId, "emailVerified", record.id);
    });
    res.json({ data: { verified: true } });
  }),
);
auth.post(
  "/reset-password",
  authLimiter,
  asyncRoute(async (req, res) => {
    const body = resetPassword.parse(req.body);
    const tokenHash = hashToken(body.token);
    await prisma.$transaction(async (tx) => {
      const record = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      if (!record) throw new AuthError("TOKEN_INVALID");
      const user = await lockUser(tx, record.userId);
      const consumed = await tx.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (!consumed.count) throw new AuthError("TOKEN_INVALID");
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.user.update({
        where: { id: user.id },
        data: { ...clearPending, passwordHash: await hashPassword(body.password) },
      });
      await revokeSessions(tx, user.id);
      await recordNotification(tx, user.id, "passwordReset", record.id);
    });
    res.json({ data: { reset: true } });
  }),
);
