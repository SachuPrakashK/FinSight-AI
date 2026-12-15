import { z } from "zod";

const optional = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);
export const config = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: optional,
    SESSION_SECRET: optional,
    SESSION_COOKIE_NAME: z.string().trim().min(1).default("finsight_session"),
    TWO_FACTOR_ENCRYPTION_KEY: optional,
    FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    GOOGLE_CALLBACK_URL: optional,
    EMAIL_HOST: optional,
    EMAIL_PORT: z.coerce.number().int().default(587),
    EMAIL_USER: optional,
    EMAIL_PASSWORD: optional,
    EMAIL_FROM: optional,
  })
  .parse(process.env);

if (config.NODE_ENV === "production") {
  if (!config.FRONTEND_ORIGIN.startsWith("https://"))
    throw new Error("Production frontend requires HTTPS");
  if (
    !config.TWO_FACTOR_ENCRYPTION_KEY ||
    !/^([a-f\d]{64}|[A-Za-z\d+/]{43}=)$/i.test(config.TWO_FACTOR_ENCRYPTION_KEY)
  )
    throw new Error("Configure a 32-byte MFA encryption key");
  if (!config.DATABASE_URL) throw new Error("DATABASE_URL is required in production");
  if (!config.SESSION_SECRET || config.SESSION_SECRET.length < 32)
    throw new Error("SESSION_SECRET must contain at least 32 characters in production");
}

if (config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET && !config.GOOGLE_CALLBACK_URL) {
  throw new Error("GOOGLE_CALLBACK_URL is required when Google OAuth is configured");
}

export const hasEmailProvider = Boolean(
  config.EMAIL_HOST && config.EMAIL_USER && config.EMAIL_PASSWORD && config.EMAIL_FROM,
);
