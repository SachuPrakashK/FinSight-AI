import type { Prisma } from "@prisma/client";
import { z } from "zod";

export const metadataSchema = z
  .object({
    planId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,100}$/)
      .optional(),
    planName: z.string().min(1).max(80).optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    amount: z
      .string()
      .regex(/^\d{1,40}(\.\d{1,4})?$/)
      .optional(),
    period: z.string().date().optional(),
    accountName: z.string().trim().min(1).max(150).optional(),
  })
  .strict();
export const destinations = z
  .enum(["/accounts", "/transactions", "/profile", "/account"])
  .or(z.string().regex(/^\/(budgets|goals)\/[A-Za-z0-9_-]{1,100}$/));
const events = {
  budgetCreated: ["budgets", "NORMAL", null],
  budgetNear: ["budgets", "HIGH", null],
  budgetFull: ["budgets", "HIGH", null],
  budgetOver: ["budgets", "HIGH", null],
  budgetEnding: ["budgets", "NORMAL", null],
  budgetCarry: ["budgets", "NORMAL", null],
  budgetEnded: ["budgets", "NORMAL", null],
  goalCreated: ["goals", "NORMAL", null],
  goalDeposit: ["goals", "NORMAL", null],
  goalWithdrawal: ["goals", "NORMAL", null],
  goal25: ["goals", "NORMAL", null],
  goal50: ["goals", "NORMAL", null],
  goal75: ["goals", "NORMAL", null],
  goalDone: ["goals", "NORMAL", null],
  goalSoon: ["goals", "NORMAL", null],
  goalLate: ["goals", "HIGH", null],
  goalReminder: ["goals", "NORMAL", null],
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
  const metadata =
    category === "budgets" || category === "goals"
      ? metadataSchema
          .required({ planId: true, planName: true, amount: true, period: true, currency: true })
          .parse(details)
      : metadataSchema.parse(details);
  return {
    event,
    category,
    priority,
    action:
      category === "budgets" || category === "goals"
        ? destinations.parse("/" + category + "/" + metadata.planId)
        : path && destinations.parse(path),
    eventKey: event + ":" + reference,
    metadata,
  };
}

export const preferences = z.object({
  budgets: z.boolean().default(true),
  goals: z.boolean().default(true),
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
