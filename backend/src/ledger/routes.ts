import { Router, type Request } from "express";
import { evaluateBudgets } from "../planning/alerts.js";
import { recordNotification } from "../notifications/service.js";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { AuthError, asyncRoute } from "../auth/http.js";
import { currentUser, requireAuth, type Transaction } from "../auth/session.service.js";
import { prisma } from "../db.js";
import { importEntries, save, changeStatus, mutate, entry, amount } from "./ledger.js";

export const ledger = Router();
ledger.use(requireAuth);
const write = (
  action: string,
  handler: (tx: Transaction, userId: string, req: Request) => Promise<unknown>,
) =>
  asyncRoute(async (req, res) => {
    const data = await mutate(
      currentUser(res).id,
      req.get("Idempotency-Key"),
      [req.path, req.body],
      action,
      async (tx) => {
        const result = await handler(tx, currentUser(res).id, req);
        if (
          ["create", "edit", "delete", "restore", "bulk", "category"].includes(action) ||
          (action === "import" && !req.body.preview)
        )
          await evaluateBudgets(tx, currentUser(res).id);
        return result;
      },
    );
    res.status(req.method === "POST" ? 201 : 200).json({ data });
  });
const filters = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    sort: z.enum(["transactionDate", "amount", "description", "type"]).default("transactionDate"),
    order: z.enum(["asc", "desc"]).default("desc"),
    deleted: z.enum(["yes", "no"]).optional(),
    start: z.string().date().optional(),
    end: z.string().date().optional(),
    accountId: z.string().optional(),
    categoryId: z.string().optional(),
    type: entry.shape.type.optional(),
    merchant: z.string().max(150).optional(),
    payment: entry.shape.payment.removeDefault().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    min: amount.optional(),
    max: amount.optional(),
    tag: z.string().optional(),
    id: z.string().max(128).optional(),
    q: z.string().max(200).optional(),
  })
  .strict();
ledger.get(
  "/transactions",
  asyncRoute(async (req, res) => {
    const userId = currentUser(res).id;
    const f = filters.parse(req.query);
    const zone =
      (await prisma.userPreference.findUnique({ where: { userId } }))?.timezone ?? "Asia/Kolkata";
    const [range] = await prisma.$queryRaw<
      { start: Date; end: Date }[]
    >`SELECT (${f.start ?? "1000-01-01"}::date::timestamp AT TIME ZONE ${zone}) AT TIME ZONE 'UTC' AS start, ((${f.end ?? "9998-12-31"}::date+1)::timestamp AT TIME ZONE ${zone}) AT TIME ZONE 'UTC' AS "end"`;
    const where: Prisma.TransactionWhereInput = {
      userId,
      id: f.id,
      deletedAt: f.deleted === "yes" ? { not: null } : null,
      type: f.type,
      currency: f.currency,
      payment: f.payment,
      transactionDate: { gte: range!.start, lt: range!.end },
      amount: { gte: f.min, lte: f.max },
      merchant: f.merchant ? { contains: f.merchant, mode: "insensitive" } : undefined,
      tags: f.tag ? { has: f.tag } : undefined,
      AND: [
        f.accountId ? { OR: [{ accountId: f.accountId }, { destinationId: f.accountId }] } : {},
        f.categoryId
          ? {
              OR: [
                { categoryId: f.categoryId },
                { splits: { array_contains: [{ categoryId: f.categoryId }] } },
              ],
            }
          : {},
        f.q
          ? {
              OR: ["description", "merchant", "notes"].map((field) => ({
                [field]: { contains: f.q, mode: "insensitive" },
              })),
            }
          : {},
      ],
    };
    if (
      (f.start && f.end && f.start > f.end) ||
      (f.min && f.max && new Prisma.Decimal(f.min).gt(f.max))
    )
      throw new AuthError("VALIDATION_ERROR");
    const [rows, total] = await prisma.$transaction([
      prisma.transaction.findMany({
        where,
        orderBy: [{ [f.sort]: f.order }, { id: "asc" }],
        skip: (f.page - 1) * 20,
        take: 20,
        include: { attachments: { select: { id: true, mime: true } } },
      }),
      prisma.transaction.count({ where }),
    ]);
    res.json({ data: { rows, total, zone } });
  }),
);
ledger.get(
  "/transactions/:id",
  asyncRoute(async (req, res) => {
    const row = await prisma.transaction.findFirst({
      where: { userId: currentUser(res).id, id: String(req.params.id) },
      include: { attachments: { select: { id: true, mime: true } } },
    });
    if (!row) throw new AuthError("NOT_FOUND", 404);
    res.json({ data: row });
  }),
);
ledger.post(
  "/transactions",
  write("create", (tx, user, req) => save(tx, user, req.body)),
);
ledger.patch(
  "/transactions/:id",
  write("edit", (tx, user, req) => save(tx, user, req.body, String(req.params.id))),
);
ledger.delete(
  "/transactions/:id",
  write("delete", (tx, user, req) => changeStatus(tx, user, String(req.params.id), false)),
);
ledger.post(
  "/transactions/:id/restore",
  write("restore", (tx, user, req) => changeStatus(tx, user, String(req.params.id), true)),
);
ledger.post(
  "/bulk",
  write("bulk", async (tx, userId, req) => {
    const { ids, categoryId, tag, remove } = z
      .object({
        ids: z.array(z.string()).min(1).max(100),
        categoryId: z.string().min(1).optional(),
        tag: z.string().min(1).optional(),
        remove: z.boolean().optional(),
      })
      .parse(req.body);
    if (tag && !(await tx.tag.findFirst({ where: { id: tag, userId, isActive: true } })))
      throw new AuthError("INVALID_TAG");
    if (!remove && !categoryId && !tag) throw new AuthError("VALIDATION_ERROR");
    const rows = await tx.transaction.findMany({
      where: { id: { in: ids }, userId, deletedAt: null },
      select: { id: true, type: true, originalId: true, tags: true },
    });
    if (rows.length !== ids.length) throw new AuthError("NOT_FOUND", 404);
    if (remove) {
      // Reverse refunds before their originals when both are selected.
      for (const row of rows.sort((a, b) => Number(!!b.originalId) - Number(!!a.originalId)))
        await changeStatus(tx, userId, row.id, false);
      return rows.length;
    }
    if (categoryId) {
      const category = await tx.category.findFirst({
        where: { id: categoryId, userId, isActive: true },
      });
      if (
        !category ||
        rows.some((r) => r.type !== category.type) ||
        (await tx.transaction.count({
          where: { userId, originalId: { in: ids }, deletedAt: null },
        }))
      )
        throw new AuthError("INVALID_CATEGORY");
      await tx.transaction.updateMany({ where: { id: { in: ids }, userId }, data: { categoryId } });
    }
    if (tag) {
      if (rows.some((r) => r.tags.length >= 30 && !r.tags.includes(tag)))
        throw new AuthError("INVALID_TAG");
      await tx.transaction.updateMany({
        where: { id: { in: ids }, userId, NOT: { tags: { has: tag } } },
        data: { tags: { push: tag } },
      });
    }
    return rows.length;
  }),
);
ledger.get(
  "/catalog",
  asyncRoute(async (_req, res) => {
    const userId = currentUser(res).id;
    const [accounts, categories, tags, usage] = await prisma.$transaction([
      prisma.account.findMany({ where: { userId } }),
      prisma.category.findMany({ where: { userId } }),
      prisma.tag.findMany({ where: { userId } }),
      prisma.$queryRaw<
        { id: string; count: number }[]
      >`SELECT id,count(*)::int FROM (SELECT id AS rowid,"categoryId" AS id FROM "Transaction" WHERE "userId"=${userId} AND "deletedAt" IS NULL UNION SELECT id,part->>'categoryId' FROM "Transaction",jsonb_array_elements(splits) part WHERE "userId"=${userId} AND "deletedAt" IS NULL) x GROUP BY id`,
    ]);
    const Exact = Prisma.Decimal.clone({ precision: 40 });
    const positions = new Map<string, { assets: Prisma.Decimal; liabilities: Prisma.Decimal }>();
    for (const a of accounts.filter((a) => a.isActive)) {
      const p = positions.get(a.currency) ?? {
        assets: new Exact(0),
        liabilities: new Exact(0),
      };
      if (a.currentBalance.lt(0)) p.liabilities = p.liabilities.plus(a.currentBalance);
      else p.assets = p.assets.plus(a.currentBalance);
      positions.set(a.currency, p);
    }
    res.json({
      data: {
        accounts,
        categories,
        tags,
        usage,
        positions: Array.from(positions, ([currency, p]) => ({
          currency,
          ...p,
          net: p.assets.plus(p.liabilities),
        })),
      },
    });
  }),
);
const name = z.string().trim().min(1).max(80);
ledger.post(
  "/categories",
  write("category", async (tx, userId, req) => {
    const { id, ...data } = z
      .object({
        id: z.string().optional(),
        name,
        type: z.enum(["income", "expense"]),
        parentId: z.string().nullable().optional(),
        icon: z.string().max(40).nullish(),
        color: z
          .string()
          .regex(/^#[0-9a-f]{6}$/i)
          .nullish(),
        isActive: z.boolean().optional(),
      })
      .parse(req.body);
    if (data.parentId) {
      const parent = await tx.category.findFirst({
        where: { userId, id: data.parentId, parentId: null, type: data.type, isActive: true },
      });
      if (
        !parent ||
        id === parent.id ||
        (id && (await tx.category.count({ where: { parentId: id } })))
      )
        throw new AuthError("INVALID_CATEGORY");
    }
    if (!id) return tx.category.create({ data: { ...data, userId } });
    const old = await tx.category.findFirst({ where: { userId, id } });
    if (!old || old.type !== data.type) throw new AuthError("INVALID_CATEGORY");
    return tx.category.update({
      where: { userId, id },
      data: { ...data, ...(old.isDefault && old.name !== data.name ? { isDefault: false } : {}) },
    });
  }),
);
ledger.post(
  "/tags",
  write("tag", async (tx, userId, req) => {
    const { id, ...data } = z
      .object({ id: z.string().optional(), name, isActive: z.boolean().optional() })
      .parse(req.body);
    if (
      id &&
      data.isActive === false &&
      (await tx.transaction.count({ where: { userId, tags: { has: id }, deletedAt: null } }))
    )
      throw new AuthError("INVALID_TAG");
    if (id && !(await tx.tag.findFirst({ where: { id, userId } })))
      throw new AuthError("INVALID_TAG");
    return id
      ? tx.tag.update({ where: { id, userId }, data })
      : tx.tag.create({ data: { ...data, userId } });
  }),
);
async function duplicateIssues(
  tx: Transaction,
  userId: string,
  zone: string,
  rows: z.infer<typeof entry>[],
) {
  // Compare calendar dates in the same zone used by the ledger. Join the batch once.
  const matches = await tx.$queryRaw<
    { index: number; description: string; externalId: string | null }[]
  >`
 SELECT r.index,t.description,t."externalId"
 FROM jsonb_to_recordset(${JSON.stringify(rows.map((row, index) => ({ ...row, index })))}::jsonb)
 AS r(index int,"accountId" text, type text,currency text,amount numeric,date date,"externalId" text)
 JOIN "Transaction" t ON t."userId"=${userId} AND t."accountId"=r."accountId" AND t."deletedAt" IS NULL
 AND (t."externalId"=r."externalId" OR (t.type=r.type AND t.currency=r.currency AND t.amount=r.amount
 AND ((t."transactionDate" AT TIME ZONE 'UTC') AT TIME ZONE ${zone})::date=r.date))`;
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const seen = new Set<string>();
  const issues = [];
  for (const [index, row] of rows.entries()) {
    const key = JSON.stringify([
      row.accountId,
      row.type,
      row.currency,
      row.date,
      new Prisma.Decimal(row.amount),
    ]);
    const exactKey = JSON.stringify([key, normalize(row.description)]);
    const external = JSON.stringify([row.accountId, row.externalId]);
    const existing = matches.filter((m) => m.index === index);
    const exact =
      seen.has(exactKey) ||
      Boolean(row.externalId && seen.has(external)) ||
      existing.some(
        (m) =>
          normalize(m.description) === normalize(row.description) ||
          Boolean(row.externalId && m.externalId === row.externalId),
      );
    if (exact || existing.length || seen.has(key))
      issues.push({ index, kind: exact ? "exact" : "possible" });
    seen.add(key);
    seen.add(exactKey);
    seen.add(external);
  }
  return issues;
}
ledger.post(
  "/import",
  write("import", async (tx, userId, req) => {
    const { rows, preview, allow } = z
      .object({
        rows: z.array(entry).min(1).max(200),
        preview: z.boolean(),
        allow: z.boolean().optional(),
      })
      .parse(req.body);
    if (!preview && !req.get("Idempotency-Key")) throw new AuthError("CONFLICT", 409);
    const zone =
      (await tx.userPreference.findUnique({ where: { userId } }))?.timezone ?? "Asia/Kolkata";
    const issues = await duplicateIssues(tx, userId, zone, rows);
    if (!preview) {
      if (issues.some((i) => i.kind === "exact") || (issues.length && !allow))
        throw new AuthError("CONFLICT", 409);
    }
    await importEntries(tx, userId, zone, rows, preview);
    const key = req.get("Idempotency-Key");
    if (!preview && key) await recordNotification(tx, userId, "csvImported", key);
    return { issues, count: rows.length };
  }),
);
ledger.post(
  "/receipts",
  write("receipt", async (tx, userId, req) => {
    const { transactionId, base64 } = z
      .object({ transactionId: z.string(), base64: z.string().max(950000) })
      .parse(req.body);
    if (
      !(await tx.transaction.findFirst({ where: { id: transactionId, userId, deletedAt: null } }))
    )
      throw new AuthError("NOT_FOUND", 404);
    const content = Buffer.from(base64, "base64");
    const head = content.subarray(0, 16).toString("hex");
    let mime = "";
    if (head.startsWith("ffd8ff") && content.subarray(-2).toString("hex") === "ffd9")
      mime = "image/jpeg";
    if (head.startsWith("89504e470d0a1a0a") && content.includes(Buffer.from("IEND")))
      mime = "image/png";
    if (
      head.startsWith("52494646") &&
      content.toString("ascii", 8, 12) === "WEBP" &&
      content.readUInt32LE(4) + 8 === content.length
    )
      mime = "image/webp";
    if (head.startsWith("255044462d") && content.includes(Buffer.from("%%EOF")))
      mime = "application/pdf";
    if (!mime || content.length < 32 || content.length > 700000)
      throw new AuthError("INVALID_FILE");
    return tx.receipt.create({ data: { transactionId, mime, content }, select: { id: true } });
  }),
);
ledger.get(
  "/receipts/:id",
  asyncRoute(async (req, res) => {
    const row = await prisma.receipt.findFirst({
      where: {
        id: String(req.params.id),
        transaction: { userId: currentUser(res).id, deletedAt: null },
      },
    });
    if (!row) throw new AuthError("NOT_FOUND", 404);
    res.set("Content-Security-Policy", "sandbox").type(row.mime).send(Buffer.from(row.content));
  }),
);
ledger.delete(
  "/receipts/:id",
  write("receipt.delete", (tx, userId, req) =>
    tx.receipt.deleteMany({ where: { id: String(req.params.id), transaction: { userId } } }),
  ),
);
