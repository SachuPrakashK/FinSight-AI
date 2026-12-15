import type express from "express";
import type { Request } from "express";
import rateLimit from "express-rate-limit";
import { config } from "../config.js";
export class AuthError extends Error {
  constructor(
    code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}
export const sessionCookie = config.SESSION_COOKIE_NAME;
export const csrfCookie = "finsight_csrf";
export const oauthStateCookie = "finsight_oauth_state";
export const mfaCookie = "finsight_mfa";
export const production = config.NODE_ENV === "production";
export const cookieOptions = {
  httpOnly: true,
  secure: production,
  sameSite: "lax" as const,
  path: "/",
};

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    if (req.path.startsWith("/google"))
      return res.redirect(config.FRONTEND_ORIGIN + "/login?error=limited");
    return res.status(429).json({ error: { code: "RATE_LIMITED" } });
  },
});

export const asyncRoute =
  (handler: (request: Request, response: express.Response) => Promise<unknown>) =>
  (request: Request, response: express.Response, next: express.NextFunction) => {
    void handler(request, response).catch(next);
  };

export function getCookie(request: Request, name: string) {
  const raw = request.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return raw ? raw.slice(name.length + 1) : undefined;
}
