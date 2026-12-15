import { z } from "zod";

const money = z.string().regex(/^-?\d{1,15}(\.\d{1,4})?$/);
export const accountFields = z.object({
  name: z.string().trim().min(1).max(100),
  accountType: z.enum([
    "bank",
    "savings",
    "current",
    "cash",
    "wallet",
    "credit_card",
    "investment",
    "loan",
    "other",
  ]),
  description: z.string().max(500).optional(),
  institution: z.string().max(100).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  icon: z.string().max(40).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
export const createAccount = accountFields
  .extend({
    openingBalance: money.default("0"),
  })
  .strict();
export const updateAccount = accountFields
  .partial()
  .extend({
    isActive: z.boolean().optional(),
  })
  .strict();
