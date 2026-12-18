import type { Prisma } from "@prisma/client";
import { z } from "zod";

export const metadataSchema = z
  .object({ accountName: z.string().trim().min(1).max(150).optional() })
  .strict();
export const destinations = z.enum(["/accounts", "/transactions", "/profile", "/account"]);
const events = {
  accountCreated: ["accounts", "NORMAL", "/accounts"],
  csvImported: ["transactions", "NORMAL", "/transactions"],
  profileUpdated: ["profile", "LOW", "/profile"],
  photoUpdated: ["profile", "LOW", "/profile"],
  photoRemoved: ["profile", "NORMAL", "/profile"],
  preferencesUpdated: ["profile", "LOW", "/profile"],
  registered: ["security", "NORMAL", null],
  emailVerified: ["security", "NORMAL", "/account"],
  passwordReset: ["security", "HIGH", "/account"],
  mfaEnabled: ["security", "HIGH", "/account"],
  mfaDisabled: ["security", "URGENT", "/account"],
} as const;
export function notificationData(
  event: keyof typeof events,
  reference: string,
  details: unknown = {},
) {
  const [category, priority, path] = events[event];
  return {
    event,
    category,
    priority,
    action: path && destinations.parse(path),
    eventKey: event + ":" + reference,
    metadata: metadataSchema.parse(details),
  };
}

export const preferences = z.object({
  profile: z.boolean().default(true),
  accounts: z.boolean().default(true),
  transactions: z.boolean().default(true),
  system: z.boolean().default(true),
});

export async function recordNotification(
  tx: Prisma.TransactionClient,
  userId: string,
  event: keyof typeof events,
  reference: string,
  details: unknown = {},
) {
  const data = notificationData(event, reference, details);
  const { category } = data;
  if (category !== "security") {
    const settings = await tx.userPreference.findUnique({ where: { userId } });
    const stored = preferences.safeParse(settings?.notificationPreferences ?? {});
    if (stored.success && !stored.data[category]) return;
  }
  await tx.notification.createMany({
    data: [{ userId, ...data }],
    skipDuplicates: true,
  });
}
