import type { User, Prisma } from "@prisma/client";
import type express from "express";
import type { Request } from "express";
import { prisma } from "../db.js";
import { hashToken, randomToken, safeEqual } from "../security.js";
import {
  AuthError,
  getCookie,
  sessionCookie,
  csrfCookie,
  mfaCookie,
  cookieOptions,
} from "./http.js";
export const userResponse = (user: User) => ({
  hasPassword: Boolean(user.passwordHash),
  id: user.id,
  email: user.email,
  name: user.name,
  createdAt: user.createdAt,
  avatarUrl: user.avatarUrl?.startsWith("/users/avatar?v=") ? user.avatarUrl : null,
  preferredLanguage: user.preferredLanguage,
  preferredCurrency: user.preferredCurrency,
  emailVerifiedAt: user.emailVerifiedAt,
  twoFactorEnabled: user.twoFactorEnabled,
});
export const currentUser = (response: express.Response) => response.locals.user as User;
export const requireAuth = (
  request: Request,
  response: express.Response,
  next: express.NextFunction,
) => {
  void (async () => {
    const token = getCookie(request, sessionCookie);
    if (!token)
      return response
        .status(401)
        .json({ error: { code: "UNAUTHORIZED", message: "Authentication is required." } });
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.deletedAt ||
      session.user.deactivatedAt
    )
      return response
        .status(401)
        .json({ error: { code: "UNAUTHORIZED", message: "Your session has expired." } });
    await prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } });
    response.locals.user = session.user;
    response.locals.sessionId = session.id;
    response.locals.csrfHash = session.csrfHash;
    if (request.method !== "GET" && !requireCsrfToken(request, response))
      throw new AuthError("CSRF_INVALID", 403);
    next();
  })().catch(next);
};

const requireCsrfToken = (request: Request, response: express.Response) => {
  const csrf = getCookie(request, csrfCookie);
  const header = request.get("x-csrf-token");
  const expected = response.locals.csrfHash as string | undefined;
  return Boolean(
    csrf && header && expected && safeEqual(csrf, header) && safeEqual(hashToken(csrf), expected),
  );
};

export type Transaction = Prisma.TransactionClient;
export async function lockUser(tx: Transaction, id: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id } });
  if (!user || user.deletedAt || user.deactivatedAt) throw new AuthError("UNAUTHORIZED", 401);
  return user;
}
const lifetime = 30 * 86400000;
export async function createSession(tx: Transaction, user: User) {
  const token = randomToken();
  const csrf = randomToken();
  await tx.session.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(token),
      csrfHash: hashToken(csrf),
      expiresAt: new Date(Date.now() + lifetime),
    },
  });
  await tx.auditLog.create({
    data: { userId: user.id, action: "auth.login", entityType: "Session" },
  });
  return { token, csrf, user: userResponse(user) };
}
export function publishSession(
  res: express.Response,
  session: Awaited<ReturnType<typeof createSession>>,
) {
  res.clearCookie(mfaCookie, cookieOptions);
  res.cookie(sessionCookie, session.token, { ...cookieOptions, maxAge: lifetime });
  res.cookie(csrfCookie, session.csrf, { ...cookieOptions, httpOnly: false, maxAge: lifetime });
  return { user: session.user };
}
export async function signIn(identity: User, res: express.Response) {
  const duration = 300000;
  const result = await prisma.$transaction(async (tx) => {
    const user = await lockUser(tx, identity.id);
    if (user.passwordHash !== identity.passwordHash)
      throw new AuthError("INVALID_CREDENTIALS", 401);
    if (!user.twoFactorEnabled) return createSession(tx, user);
    const challenge = randomToken();
    await tx.mfaLoginChallenge.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(challenge),
        expiresAt: new Date(Date.now() + duration),
      },
    });
    return { challenge };
  });
  if ("challenge" in result) {
    res.cookie(mfaCookie, result.challenge, { ...cookieOptions, maxAge: duration });
    return { requiresTwoFactor: true };
  }
  return publishSession(res, result);
}
export const clearPending = { pendingSecret: null, pendingUntil: null, pendingSessionId: null };
export async function revokeSessions(tx: Transaction, userId: string, except?: string) {
  await tx.session.updateMany({
    where: { userId, revokedAt: null, id: { not: except } },
    data: { revokedAt: new Date() },
  });
  await tx.mfaLoginChallenge.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: new Date() },
  });
}
