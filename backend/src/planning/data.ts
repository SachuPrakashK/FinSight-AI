import { Prisma, type Budget } from "@prisma/client";
import type { PlanCard, PlanKind, PlanPage } from "@finsight/shared";
import { localToday, shift } from "../dashboard/periods.js";
import { boundary, validZone } from "../dashboard/dashboard.service.js";
import { budgetCard, goalCard, D, percent, month, type Flow } from "./calculations.js";
import { AuthError } from "../auth/http.js";
type Tx = Prisma.TransactionClient;
export async function calendar(tx: Tx, userId: string) {
  const prefs = await tx.userPreference.findUnique({ where: { userId } });
  const zone = validZone(prefs?.timezone ?? "Asia/Kolkata");
  return { zone, today: localToday(zone) };
}
// A split contributes each matching share exactly once. A transfer contributes its fee only.
function eligible(ids: string[], userId: string, zone: string, start: string, end: string) {
  const day = Prisma.sql`to_char((t."transactionDate" AT TIME ZONE 'UTC') AT TIME ZONE ${zone},'YYYY-MM-DD')`;
  return Prisma.sql`SELECT b.id AS plan,t.id,t.description,${day} AS day,
 CASE t.type WHEN 'split' THEN (part->>'amount')::numeric WHEN 'refund' THEN -t.amount WHEN 'transfer' THEN t.fee ELSE t.amount END AS amount
 FROM "Budget" b JOIN "Transaction" t ON b."userId"=t."userId" AND b.currency=t.currency AND (b."accountId" IS NULL OR b."accountId"=t."accountId")
 LEFT JOIN LATERAL jsonb_array_elements(t.splits) part ON true
 LEFT JOIN "Category" c ON c.id=coalesce(part->>'categoryId',t."categoryId") AND c."userId"=b."userId"
 WHERE b."userId"=${userId} AND b.id IN (${Prisma.join(ids)}) AND t."deletedAt" IS NULL
 AND t."transactionDate">=${boundary(start, zone)} AND t."transactionDate"<${boundary(shift(end, 1), zone)}
 AND (b."categoryId" IS NULL OR b."categoryId" IN (c.id,c."parentId"))
 AND (t.type IN ('expense','refund','split') OR (t.type='transfer' AND t.fee>0))`;
}
export async function cards(
  tx: Tx,
  userId: string,
  kind: PlanKind,
  today: string,
  zone: string,
  report = today,
  filter: {
    id?: string;
    currency?: string;
    accountId?: string;
    archivedAt?: null;
    notify?: boolean;
  } = {},
): Promise<PlanCard[]> {
  const where = { userId, ...filter };
  const groups = new Map<string, Flow[]>();
  function group(rows: (Flow & { plan: string })[]) {
    for (const row of rows) {
      const list = groups.get(row.plan) ?? [];
      list.push(row);
      groups.set(row.plan, list);
    }
  }
  if (kind === "goals") {
    const goals = await tx.savingsGoal.findMany({ where, orderBy: { id: "asc" } });
    if (!goals.length) return [];
    group(
      await tx.$queryRaw<
        (Flow & { plan: string })[]
      >`SELECT "goalId" plan,day,sum(CASE WHEN withdrawal THEN -amount ELSE amount END) amount FROM "GoalEntry" WHERE "userId"=${userId} AND "goalId" IN (${Prisma.join(goals.map((g) => g.id))}) AND "correctedAt" IS NULL GROUP BY 1,2 ORDER BY 2`,
    );
    return goals.map((g) => goalCard(g, groups.get(g.id) ?? [], today, !!filter.id));
  }
  const budgets = await tx.budget.findMany({
    where,
    include: { revisions: { orderBy: { effective: "asc" } } },
    orderBy: { id: "asc" },
  });
  if (!budgets.length) return [];
  const first = budgets.reduce((day, b) => (b.start < day ? b.start : day), report);
  const last = budgets.reduce(
    (day, b) => (b.end && b.end > day ? b.end : day),
    shift(month(report, 1), -1),
  );
  const sql = eligible(
    budgets.map((b) => b.id),
    userId,
    zone,
    first,
    last,
  );
  group(
    await tx.$queryRaw<
      (Flow & { plan: string })[]
    >`SELECT plan,day,sum(amount) amount FROM (${sql}) e GROUP BY 1,2 ORDER BY 2`,
  );
  return budgets.map((b) => budgetCard(b, groups.get(b.id) ?? [], today, report, !!filter.id));
}
export async function entries(
  tx: Tx,
  userId: string,
  kind: PlanKind,
  card: PlanCard,
  zone: string,
  page: number,
) {
  const skip = (page - 1) * 20;
  if (kind === "goals")
    return tx.goalEntry.findMany({
      where: { goalId: card.id, userId },
      orderBy: [{ day: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: 20,
      skip,
    });
  const sql = eligible([card.id], userId, zone, card.start, card.end!);
  return tx.$queryRaw`SELECT id,day,description notes,abs(sum(amount)) amount,sum(amount)<0 withdrawal FROM (${sql}) e GROUP BY id,day,description ORDER BY day DESC,id LIMIT 20 OFFSET ${skip}`;
}
export function summarize(
  items: PlanCard[],
  kind: PlanKind,
  historical = false,
): PlanPage["summary"] {
  const active = items.filter(
    (c) => !c.archived && (historical || !["upcoming", "ended"].includes(c.status)),
  );
  // Never consolidate intersecting user-defined scopes. Use the broadest current envelope.
  const broad = active.find((c) => !c.categoryId && !c.accountId && c.monthly);
  const pool = kind === "goals" ? active : broad ? [broad] : active.length === 1 ? active : [];
  const sum = (key: "value" | "limit" | "remaining") =>
    pool.reduce((v, c) => v.add(c[key]), new D(0));
  const value = sum("value"),
    limit = sum("limit");
  return {
    value: value.toFixed(4),
    limit: limit.toFixed(4),
    remaining: sum("remaining").toFixed(4),
    percent: percent(value, limit),
    scope: kind === "goals" ? "goals" : (pool[0]?.name ?? ""),
    active: active.filter((c) => !c.paused && c.status !== "completed").length,
    near: active.filter(
      (c) =>
        !c.paused &&
        ["near", "full", "soon", "overdue"].includes(
          c.indicator === "risk" ? c.status : c.indicator,
        ),
    ).length,
    completed: active.filter((c) => c.status === "completed").length,
    exceeded: active.filter((c) => c.status === "exceeded").length,
  };
}
export async function checkConflict(
  tx: Tx,
  userId: string,
  b: Pick<Budget, "currency" | "categoryId" | "accountId" | "start" | "end">,
  except?: string,
) {
  const conflict = await tx.budget.findFirst({
    where: {
      userId,
      id: except ? { not: except } : undefined,
      archivedAt: null,
      currency: b.currency,
      categoryId: b.categoryId,
      accountId: b.accountId,
      ...(b.end ? { start: { lte: b.end }, end: { gte: b.start } } : { end: null }),
    },
  });
  if (conflict) throw new AuthError("CONFLICT", 409);
}
