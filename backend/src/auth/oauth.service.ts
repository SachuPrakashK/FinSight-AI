import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { config } from "../config.js";
import { safeEqual } from "../security.js";
import { prisma } from "../db.js";
import { asyncRoute, authLimiter, cookieOptions, oauthStateCookie, getCookie } from "./http.js";
import { notificationData } from "../notifications/service.js";
import { languages } from "./auth.validation.js";
import { signIn } from "./session.service.js";
export const google = Router();
const oauthClient =
  config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET
    ? new OAuth2Client(config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET)
    : undefined;

google.get("/", authLimiter, (_request, response) => {
  if (!oauthClient || !config.GOOGLE_CLIENT_ID)
    return response.redirect(config.FRONTEND_ORIGIN + "/login?error=google");
  const language = languages.catch("en").parse(_request.query.language);
  const state = language + "." + randomBytes(24).toString("base64url");
  response.cookie(oauthStateCookie, state, { ...cookieOptions, maxAge: 10 * 60 * 1000 });
  const redirectUri = config.GOOGLE_CALLBACK_URL;
  if (!redirectUri) return response.redirect(config.FRONTEND_ORIGIN + "/login?error=google");
  const verifier = randomBytes(32).toString("base64url");
  response.cookie("finsight_oauth_verifier", verifier, {
    ...cookieOptions,
    maxAge: 10 * 60 * 1000,
  });
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return response.redirect(
    oauthClient.generateAuthUrl({
      access_type: "online",
      scope: ["openid", "email", "profile"],
      state,
      redirect_uri: redirectUri,
      response_type: "code",
      code_challenge: challenge,
      code_challenge_method: CodeChallengeMethod.S256,
    }),
  );
});
google.get(
  "/callback",
  authLimiter,
  asyncRoute(async (request, response) => {
    const expectedState = getCookie(request, oauthStateCookie);
    const verifier = getCookie(request, "finsight_oauth_verifier");
    response.clearCookie(oauthStateCookie, cookieOptions);
    response.clearCookie("finsight_oauth_verifier", cookieOptions);
    if (
      typeof request.query.state !== "string" ||
      !expectedState ||
      !verifier ||
      !safeEqual(expectedState, request.query.state)
    )
      return response.redirect(`${config.FRONTEND_ORIGIN}/login?error=google`);
    if (request.query.error === "access_denied")
      return response.redirect(config.FRONTEND_ORIGIN + "/login?error=cancelled");
    if (!oauthClient || request.query.error || typeof request.query.code !== "string")
      return response.redirect(config.FRONTEND_ORIGIN + "/login?error=google");
    const redirectUri = config.GOOGLE_CALLBACK_URL;
    if (!redirectUri) return response.redirect(`${config.FRONTEND_ORIGIN}/login?error=google`);
    try {
      const { tokens } = await oauthClient.getToken({
        code: request.query.code,
        redirect_uri: redirectUri,
        codeVerifier: verifier,
      });
      const ticket = await oauthClient.verifyIdToken({
        idToken: tokens.id_token ?? "",
        audience: config.GOOGLE_CLIENT_ID,
      });
      const claims = ticket.getPayload();
      if (!claims?.sub || !claims.email || !claims.email_verified)
        return response.redirect(`${config.FRONTEND_ORIGIN}/login?error=google`);
      let oauthUser = (
        await prisma.oAuthAccount.findUnique({
          where: {
            provider_providerAccountId: { provider: "google", providerAccountId: claims.sub },
          },
          include: { user: true },
        })
      )?.user;
      if (!oauthUser) {
        const existing = await prisma.user.findUnique({
          where: { email: claims.email.toLowerCase() },
        });
        if (existing)
          return response.redirect(`${config.FRONTEND_ORIGIN}/login?error=google_account_link`);
        const preferredLanguage = languages.parse(expectedState.split(".")[0]);
        const user = await prisma.user.create({
          data: {
            email: claims.email.toLowerCase(),
            name: claims.name || claims.email,
            avatarUrl: claims.picture,
            emailVerifiedAt: new Date(),
            preferredLanguage,
            preference: { create: { language: preferredLanguage } },
            notifications: { create: notificationData("registered", "signup") },
            oauthAccounts: { create: { provider: "google", providerAccountId: claims.sub } },
          },
        });
        oauthUser = user;
      }
      if (!oauthUser) return response.redirect(`${config.FRONTEND_ORIGIN}/login?error=google`);

      const result = await signIn(oauthUser, response);
      return response.redirect(
        config.FRONTEND_ORIGIN + ("requiresTwoFactor" in result ? "/two-factor" : "/"),
      );
    } catch {
      return response.redirect(config.FRONTEND_ORIGIN + "/login?error=google");
    }
  }),
);
