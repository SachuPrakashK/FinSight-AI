import nodemailer from "nodemailer";
import type { User } from "@prisma/client";
import { config, hasEmailProvider } from "../config.js";
import { prisma } from "../db.js";
import { randomToken, hashToken } from "../security.js";
async function sendEmail(to: string, subject: string, text: string, html: string) {
  if (!hasEmailProvider) return false;
  const transport = nodemailer.createTransport({
    host: config.EMAIL_HOST,
    port: config.EMAIL_PORT,
    secure: config.EMAIL_PORT === 465,
    requireTLS: config.NODE_ENV === "production",
    auth: { user: config.EMAIL_USER, pass: config.EMAIL_PASSWORD },
  });
  try {
    await transport.sendMail({ from: config.EMAIL_FROM, to, subject, text, html });
  } catch {
    return false;
  }
  return true;
}

const subjects: Record<string, [string, string]> = {
  en: ["Verify your email", "Reset your password"],
  ml: ["ഇമെയിൽ സ്ഥിരീകരിക്കുക", "പാസ്‌വേഡ് പുനഃസജ്ജമാക്കുക"],
  hi: ["ईमेल सत्यापित करें", "पासवर्ड रीसेट करें"],
  ta: ["மின்னஞ்சலை உறுதிப்படுத்தவும்", "கடவுச்சொல்லை மீட்டமைக்கவும்"],
};
export async function sendLink(user: User, action: "verify-email" | "reset-password") {
  const reset = action === "reset-password";
  const token = randomToken();
  const data = {
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + (reset ? 1 : 24) * 3600000),
  };
  if (reset) await prisma.passwordResetToken.create({ data });
  else await prisma.emailVerificationToken.create({ data });
  const link = config.FRONTEND_ORIGIN + "/" + action + "?token=" + token;
  const label = (subjects[user.preferredLanguage] ?? subjects.en!)[reset ? 1 : 0];
  const sent = await sendEmail(
    user.email,
    "FinSight AI — " + label,
    label + " " + link,
    '<a href="' + link + '">' + label + "</a>",
  );
  return {
    sent,
    developmentEmailPreview: !sent && config.NODE_ENV === "development" ? link : undefined,
  };
}
