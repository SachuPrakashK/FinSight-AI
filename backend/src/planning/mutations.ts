import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { AuthError } from "../auth/http.js";
import { cards, checkConflict } from "./data.js";
import { D, month } from "./calculations.js";
import { alert, evaluateBudgets, goalEvents } from "./alerts.js";

type Tx = Prisma.TransactionClient;
export const key = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const money = z.string().regex(/^\d{1,15}(\.\d{1,4})?$/);
const positive = money.refine((v) => /[1-9]/.test(v));
export const date = z
  .string()
  .date()
  .min(10)
  .refine((d) => d >= "1900-01-01" && d <= "2199-12-31");
export const currency = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .refine((code) => Intl.supportedValuesOf("currency").includes(code));
const notes = z.string().trim().max(500).nullable().default(null);
const common = z
  .object({
    name: z.string().trim().min(1).max(80),
    currency,
    accountId: key.nullable().default(null),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .default("#197252"),
    notes,
    notify: z.boolean().default(true),
  })
  .strict();
const budget = common.extend({
  categoryId: key.nullable().default(null),
  amount: positive,
  threshold: z.number().int().min(1).max(99).default(80),
  rollover: z.boolean().default(false),
  start: date,
  end: date.nullable().default(null),
  current: z.boolean().default(false),
});
const goal = common.extend({
  category: z.enum([
    "emergency",
    "travel",
    "education",
    "home",
    "vehicle",
    "wedding",
    "electronics",
    "health",
    "retirement",
    "debt",
    "other",
  ]),
  target: positive,
  planned: money.default("0"),
  initial: money.default("0"),
  deadline: date.nullable().default(null),
  priority: z.enum(["HIGH", "NORMAL", "LOW"]).default("NORMAL"),
});
const allocation = z
  .object({
    day: date,
    amount: positive,
    withdrawal: z.boolean(),
    notes,
    reference: z.string().trim().max(100).nullable().default(null),
  })
  .strict();
function reject(code = "CONFLICT"): never {
  throw new AuthError(code, 409);
}
export function missing(): never {
  throw new AuthError("NOT_FOUND", 404);
}
async function references(
  tx: Tx,
  userId: string,
  data: z.infer<typeof common>,
  categoryId?: string | null,
) {
  if (
    data.accountId &&
    !(await tx.account.findFirst({
      where: { userId, id: data.accountId, isActive: true, currency: data.currency },
    }))
  )
    reject("INVALID_ACCOUNT");
  if (
    categoryId &&
    !(await tx.category.findFirst({
      where: { userId, id: categoryId, isActive: true, type: "expense" },
    }))
  )
    reject("INVALID_CATEGORY");
}
export interface Context {
  tx: Tx;
  userId: string;
  id?: string;
  action: string;
  body: unknown;
  today: string;
  zone: string;
}
export async function writeBudget({ tx, userId, id, action, body, today, zone }: Context) {
  const old = id
    ? await tx.budget.findFirst({
        where: { id, userId },
        include: { revisions: { orderBy: { effective: "asc" } } },
      })
    : null;
  if (id && !old) missing();
  if (old && ["archive", "restore"].includes(action)) {
    z.object({}).strict().parse(body);
    const restore = action === "restore";
    if (restore !== !!old.archivedAt) reject();
    if (restore) {
      await references(tx, userId, old, old.categoryId);
      await checkConflict(tx, userId, old, old.id);
      if (!old.end) {
        const effective = old.start > today ? old.start : month(today);
        const rev = old.revisions.filter((r) => r.effective <= effective).at(-1)!;
        await tx.budgetRevision.upsert({
          where: { budgetId_effective: { budgetId: old.id, effective } },
          create: { ...rev, effective, reset: true },
          update: { reset: true },
        });
      }
    }
    await tx.budget.update({
      where: { id: old.id },
      data: { archivedAt: restore ? null : new Date() },
    });
    return { id };
  }
  const { amount, rollover, threshold, current, ...data } = budget.parse(body);
  if (
    data.end
      ? data.end < data.start ||
        rollover ||
        Date.parse(data.end) - Date.parse(data.start) > 366 * 86400000
      : !data.start.endsWith("-01")
  )
    reject("DATES");
  await references(tx, userId, data, data.categoryId);
  const rev = { amount, rollover, threshold };
  if (old && action === "edit") {
    if (
      old.archivedAt ||
      old.currency !== data.currency ||
      old.start !== data.start ||
      old.end !== data.end ||
      old.categoryId !== data.categoryId ||
      old.accountId !== data.accountId ||
      (old.end && old.end < today)
    )
      reject();
    const effective = old.end || old.start > today ? old.start : month(today, current ? 0 : 1);
    await tx.budget.update({
      where: { id: old.id },
      data: { name: data.name, notes: data.notes, color: data.color, notify: data.notify },
    });
    await tx.budgetRevision.upsert({
      where: { budgetId_effective: { budgetId: old.id, effective } },
      create: { budgetId: old.id, effective, ...rev },
      update: rev,
    });
  } else {
    await checkConflict(tx, userId, data);
    const created = await tx.budget.create({
      data: { ...data, userId, revisions: { create: { ...rev, effective: data.start } } },
    });
    id = created.id;
    const [card] = await cards(tx, userId, "budgets", today, zone, today, { id });
    await alert(tx, userId, card!, "budgetCreated", "created", amount);
  }
  await evaluateBudgets(tx, userId);
  return { id };
}
export async function writeGoal(
  { tx, userId, id, action, body, today, zone }: Context,
  correction?: string,
) {
  const old = id ? await tx.savingsGoal.findFirst({ where: { id, userId } }) : null;
  if (id && !old) missing();
  if (old?.archivedAt && action !== "restore") reject();
  let entryId: string | undefined;
  let withdrawal = false;
  if (old && ["pause", "resume", "archive", "restore"].includes(action)) {
    z.object({}).strict().parse(body);
    if (action === "pause" && old.achievedAt) reject();
    if (action === "restore") await references(tx, userId, old);
    await tx.savingsGoal.update({
      where: { id: old.id },
      data:
        action === "pause" || action === "resume"
          ? { paused: action === "pause" }
          : { archivedAt: action === "archive" ? new Date() : null },
    });
  } else if (old && action === "contributions") {
    if (old.paused) reject();
    const data = allocation.parse(body);
    if (data.day > today) reject("DATES");
    if (correction) {
      const updated = await tx.goalEntry.updateMany({
        where: { userId, goalId: old.id, id: correction, correctedAt: null },
        data: { correctedAt: new Date() },
      });
      if (!updated.count) missing();
    }
    const entry = await tx.goalEntry.create({
      data: { userId, goalId: old.id, ...data, replaces: correction },
    });
    entryId = entry.id;
    withdrawal = entry.withdrawal;
    const [invalid] = await tx.$queryRaw<
      { minimum: Prisma.Decimal }[]
    >`SELECT min(balance) minimum FROM (SELECT sum(CASE WHEN withdrawal THEN -amount ELSE amount END) OVER (ORDER BY day) balance FROM "GoalEntry" WHERE "goalId"=${old.id} AND "userId"=${userId} AND "correctedAt" IS NULL) net`;
    if (invalid?.minimum.lt(0)) reject("INSUFFICIENT");
  } else {
    const { initial, ...data } = goal.parse(body);
    if (data.deadline && data.deadline < today && data.deadline !== old?.deadline) reject("DATES");
    await references(tx, userId, data);
    if (old) {
      if (old.currency !== data.currency || new D(initial).gt(0)) reject();
      await tx.savingsGoal.update({ where: { id: old.id }, data });
    } else {
      const created = await tx.savingsGoal.create({ data: { userId, ...data } });
      id = created.id;
      if (new D(initial).gt(0))
        entryId = (
          await tx.goalEntry.create({
            data: { goalId: id, userId, amount: initial, day: today, withdrawal: false },
          })
        ).id;
    }
  }
  const [card] = await cards(tx, userId, "goals", today, zone, today, { id });
  if (!card) missing();
  const achieved = new D(card.value).gte(card.limit);
  if (!!old?.achievedAt !== achieved)
    await tx.savingsGoal.update({
      where: { id },
      data: { achievedAt: achieved ? new Date() : null, paused: false },
    });
  if (!old) await alert(tx, userId, card, "goalCreated", "created", card.limit);
  if (entryId)
    await alert(tx, userId, card, withdrawal ? "goalWithdrawal" : "goalDeposit", entryId);
  await goalEvents(tx, userId, card);
  return { id, entryId };
}
