import { Prisma } from "@prisma/client";
import { z } from "zod";
import { AuthError } from "../auth/http.js";
import { lockUser, type Transaction } from "../auth/session.service.js";
import { prisma } from "../db.js";
import { createHash } from "node:crypto";

const Decimal = Prisma.Decimal.clone({ precision: 40 });
export const amount = z.string().regex(/^\d{1,15}(\.\d{1,4})?$/);
const positive = amount.pipe(z.string().refine((value) => new Decimal(value).gt(0)));
const id = z.string().min(1).max(128);
export const entry = z
  .object({
    type: z.enum(["income", "expense", "transfer", "split", "refund", "increase", "decrease"]),
    accountId: id,
    currency: z.string().regex(/^[A-Z]{3}$/),
    amount: positive,
    date: z.string().date(),
    description: z.string().trim().min(1).max(250),
    categoryId: id.nullish(),
    destinationId: id.nullish(),
    originalId: id.nullish(),
    merchant: z.string().max(150).nullish(),
    notes: z.string().max(2000).nullish(),
    externalId: z.string().max(150).nullish(),
    payment: z
      .enum(["cash", "upi", "debit", "credit_card", "bank", "wallet", "other"])
      .default("other"),
    fee: amount.default("0"),
    tags: z.array(id).max(30).default([]),
    splits: z
      .array(z.object({ categoryId: id, amount: positive }))
      .max(50)
      .default([]),
  })
  .strict();
export type Entry = z.infer<typeof entry>;

export async function mutate(
  userId: string,
  key: string | undefined,
  input: unknown,
  action: string,
  work: (tx: Transaction) => Promise<unknown>,
) {
  const digest = createHash("sha256")
    .update(JSON.stringify([action, input]))
    .digest("hex");
  return prisma.$transaction(
    async (tx) => {
      await lockUser(tx, userId);
      if (key) {
        id.parse(key);
        const recorded = await tx.ledgerRequest.findUnique({
          where: { userId_key: { userId, key } },
        });
        if (recorded) {
          if (recorded.digest !== digest) throw new AuthError("CONFLICT", 409);
          return recorded.result;
        }
      }
      const result = await work(tx);
      await tx.auditLog.create({ data: { userId, entityType: "Ledger", action } });
      if (key)
        await tx.ledgerRequest.create({
          data: { userId, key, digest, result: JSON.parse(JSON.stringify(result)) },
        });
      return result;
    },
    { timeout: 30000 },
  );
}

type Posting = {
  accountId: string;
  destinationId?: string | null;
  type: string;
  amount: Prisma.Decimal | string;
  fee: Prisma.Decimal | string;
};
function sourceDelta(row: Posting, direction: 1 | -1) {
  const amount = new Decimal(row.amount).times(direction);
  const credit = ["income", "refund", "increase"].includes(row.type);
  return credit ? amount : amount.negated().minus(new Decimal(row.fee).times(direction));
}
async function apply(tx: Transaction, userId: string, row: Posting, direction: 1 | -1) {
  const delta = sourceDelta(row, direction);
  await tx.account.update({
    where: { id: row.accountId, userId },
    data: { currentBalance: { increment: delta.toFixed(4) } },
  });
  if (row.type === "transfer" && row.destinationId) {
    await tx.account.update({
      where: { id: row.destinationId, userId },
      data: { currentBalance: { increment: new Decimal(row.amount).times(direction).toFixed(4) } },
    });
  }
}

async function validate(tx: Transaction, userId: string, data: Entry, editing?: string) {
  const { type, destinationId, accountId, originalId, splits, tags } = data;
  if (type === "transfer") {
    if (!destinationId || destinationId === accountId) throw new AuthError("INVALID_ACCOUNT");
  } else if (destinationId || !new Decimal(data.fee).isZero())
    throw new AuthError("INVALID_ACCOUNT");
  const ids = destinationId ? [accountId, destinationId] : [accountId];
  const accounts = await tx.account.findMany({
    where: { userId, id: { in: ids }, isActive: true },
  });
  if (accounts.length !== ids.length) throw new AuthError("INVALID_ACCOUNT");
  if (accounts.some((a) => a.currency !== data.currency)) throw new AuthError("CURRENCY_MISMATCH");
  if (type === "split") {
    const sum = splits.reduce((total, s) => total.plus(s.amount), new Decimal(0));
    if (splits.length < 2 || !sum.eq(data.amount) || data.categoryId)
      throw new AuthError("SPLIT_SUM");
  } else if (splits.length) throw new AuthError("SPLIT_SUM");
  if (originalId) {
    const original = await tx.transaction.findFirst({
      where: {
        id: originalId,
        userId,
        deletedAt: null,
        type: "expense",
        currency: data.currency,
        accountId,
      },
    });
    if (type !== "refund" || !original || editing === originalId)
      throw new AuthError("REFUND_LIMIT");
    const refunded = await tx.transaction.aggregate({
      where: { userId, originalId, deletedAt: null, id: { not: editing } },
      _sum: { amount: true },
    });
    if (new Decimal(refunded._sum.amount ?? 0).plus(data.amount).gt(original.amount))
      throw new AuthError("REFUND_LIMIT");
    data.categoryId = original.categoryId;
  }
  const categories = new Set(splits.map((s) => s.categoryId));
  if (data.categoryId) categories.add(data.categoryId);
  if (
    categories.size &&
    (await tx.category.count({
      where: {
        id: { in: [...categories] },
        userId,
        isActive: originalId ? undefined : true,
        type: type === "income" ? "income" : "expense",
      },
    })) !== categories.size
  )
    throw new AuthError("INVALID_CATEGORY");
  if (
    tags.length &&
    (await tx.tag.count({ where: { id: { in: tags }, userId, isActive: true } })) !== tags.length
  )
    throw new AuthError("INVALID_TAG");
}

export async function save(tx: Transaction, userId: string, input: unknown, editing?: string) {
  const data = entry.parse(input);
  if (editing) await reverse(tx, userId, editing);
  await validate(tx, userId, data, editing);
  const { date, ...fields } = data;
  const zone =
    (await tx.userPreference.findUnique({ where: { userId } }))?.timezone ?? "Asia/Kolkata";
  const [instant] = await tx.$queryRaw<
    { stamp: Date }[]
  >`SELECT ((${date}::date + time '12:00') AT TIME ZONE ${zone}) AT TIME ZONE 'UTC' AS stamp`;
  const values = {
    ...fields,
    userId,
    transactionDate: instant!.stamp,
    categoryId: data.categoryId ?? null,
    destinationId: data.destinationId ?? null,
    originalId: data.originalId ?? null,
    notes: data.notes ?? null,
    merchant: data.merchant ?? null,
    externalId: data.externalId ?? null,
  };
  const saved = editing
    ? await tx.transaction.update({ where: { id: editing, userId }, data: values })
    : await tx.transaction.create({ data: values });
  await apply(tx, userId, saved, 1);
  return saved;
}

async function reverse(tx: Transaction, userId: string, id: string) {
  const row = await tx.transaction.findFirst({ where: { id, userId, deletedAt: null } });
  if (!row) throw new AuthError("NOT_FOUND", 404);
  // Keep the original expense immutable while any linked refund is live.
  if (await tx.transaction.count({ where: { userId, originalId: id, deletedAt: null } }))
    throw new AuthError("REFUND_LIMIT", 409);
  await apply(tx, userId, row, -1);
}

export async function changeStatus(tx: Transaction, userId: string, id: string, restore: boolean) {
  if (restore) {
    const row = await tx.transaction.findFirst({ where: { id, userId, deletedAt: { not: null } } });
    if (!row) throw new AuthError("NOT_FOUND", 404);
    const data = entry.parse({
      ...pickEntry(row),
      date: row.transactionDate.toISOString().slice(0, 10),
    });
    await validate(tx, userId, data, id);
    if (data.categoryId !== row.categoryId) throw new AuthError("REFUND_LIMIT");
    await apply(tx, userId, row, 1);
  } else await reverse(tx, userId, id);
  return tx.transaction.update({
    where: { id, userId },
    data: { deletedAt: restore ? null : new Date() },
  });
}
export function pickEntry(row: Prisma.TransactionGetPayload<object>) {
  const fields = Object.fromEntries(Object.entries(row).filter(([key]) => key in entry.shape));
  return { ...fields, amount: row.amount.toFixed(4), fee: row.fee.toFixed(4) };
}
/** CSV batches are ordinary income/expense rows for one account. Validate references in sets. */
export async function importEntries(
  tx: Transaction,
  userId: string,
  zone: string,
  rows: Entry[],
  preview: boolean,
) {
  const accountId = rows[0]!.accountId;
  const account = await tx.account.findFirst({ where: { id: accountId, userId, isActive: true } });
  if (!account) throw new AuthError("INVALID_ACCOUNT");
  const categories = await tx.category.findMany({
    where: { userId, isActive: true },
    select: { id: true, type: true },
  });
  const byId = new Map(categories.map((c) => [c.id, c.type]));
  let delta = new Decimal(0);
  for (const row of rows) {
    if (row.accountId !== accountId || row.currency !== account.currency)
      throw new AuthError("INVALID_ACCOUNT");
    if (
      !["income", "expense"].includes(row.type) ||
      row.splits.length ||
      row.tags.length ||
      row.destinationId ||
      row.originalId ||
      !new Decimal(row.fee).isZero()
    )
      throw new AuthError("VALIDATION_ERROR");
    if (row.categoryId && byId.get(row.categoryId) !== row.type)
      throw new AuthError("INVALID_CATEGORY");
    delta = delta.plus(sourceDelta(row, 1));
  }
  if (preview) return;
  const stamps = await tx.$queryRaw<
    { stamp: Date }[]
  >`SELECT ((day::date+time '12:00') AT TIME ZONE ${zone}) AT TIME ZONE 'UTC' AS stamp FROM jsonb_array_elements_text(${JSON.stringify(rows.map((r) => r.date))}::jsonb) WITH ORDINALITY AS d(day,n) ORDER BY n`;
  await tx.transaction.createMany({
    data: rows.map((row, i) => {
      const fields = entry.omit({ date: true }).strip().parse(row);
      return { ...fields, userId, transactionDate: stamps[i]!.stamp };
    }),
  });
  await tx.account.update({
    where: { id: accountId, userId },
    data: { currentBalance: { increment: delta.toFixed(4) } },
  });
}
