import { Prisma } from "@prisma/client";
import type { Dashboard, DashboardFilters, RecentTransaction } from "@finsight/shared";
import { prisma } from "../db.js";
import { AuthError } from "../auth/http.js";
import { activity, balances, type LedgerRow } from "./calculations.js";
import { periods, localToday, shift } from "./periods.js";

export function validZone(candidate: string) {
  try {
    if (!/^[A-Za-z]/.test(candidate)) return "Asia/Kolkata";
    new Intl.DateTimeFormat("en", { timeZone: candidate });
    return candidate;
  } catch {
    return "Asia/Kolkata";
  }
}
// Prisma stores UTC timestamps without a zone. Convert each local midnight independently for DST.
export function boundary(day: string, zone: string) {
  return Prisma.sql`((${day}::date::timestamp AT TIME ZONE ${zone}) AT TIME ZONE 'UTC')`;
}
type RecentRow = Omit<RecentTransaction, "category" | "amount"> & {
  categoryId: string | null;
  amount: Prisma.Decimal;
};

export async function loadDashboard(
  userId: string,
  preferred: string,
  input: DashboardFilters,
): Promise<Dashboard> {
  return prisma.$transaction(
    async (tx) => {
      const preference = await tx.userPreference.findUnique({
        where: { userId },
        select: { timezone: true },
      });
      const timezone = validZone(preference?.timezone ?? "Asia/Kolkata");
      const today = localToday(timezone);
      const { range, comparison } = periods(input, today);
      const available = await tx.account.findMany({
        where: { userId },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      const options = available.map(({ id, name, currency }) => ({ id, name, currency }));
      const requested = available.find((a) => a.id === input.account);
      if (input.account && !requested) throw new AuthError("INVALID_ACCOUNT");
      const currencies = new Set(options.map((a) => a.currency));
      const fallback = currencies.has(preferred)
        ? preferred
        : (available[0]?.currency ?? preferred);
      const currency = input.currency ?? requested?.currency ?? fallback;
      if (
        (requested && requested.currency !== currency) ||
        (!currencies.has(currency) && currency !== fallback)
      )
        throw new AuthError("INVALID_CURRENCY");
      const selected = available.filter(
        (a) => a.currency === currency && (!requested || a.id === requested.id),
      );
      const labels = await tx.category.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          translationKey: true,
          isDefault: true,
          icon: true,
          color: true,
        },
      });
      const categories = new Map(labels.map(({ id, ...label }) => [id, label]));
      const accountIds = Prisma.join(
        selected.length ? selected.map((account) => account.id) : [null],
      );
      const scope = Prisma.sql`t."userId" = ${userId} AND t.currency = ${currency}
        AND t."deletedAt" IS NULL AND t."accountId" IN (${accountIds})`;
      const day = Prisma.sql`to_char((t."transactionDate" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM-DD')`;
      const start = boundary(range.start, timezone);
      const end = boundary(shift(range.end, 1), timezone);
      const rows = await tx.$queryRaw<LedgerRow[]>`
        SELECT ${day} AS day, CASE WHEN t.type='income' THEN 'income' ELSE 'expense' END AS type,
        c.id AS "categoryId", sum(CASE t.type WHEN 'split' THEN (part->>'amount')::numeric
        WHEN 'refund' THEN -t.amount WHEN 'transfer' THEN t.fee ELSE t.amount END) AS amount
        FROM "Transaction" t LEFT JOIN LATERAL jsonb_array_elements(t.splits) part ON true
        LEFT JOIN "Category" c ON c.id=coalesce(part->>'categoryId',t."categoryId") AND c."userId"=t."userId"
        WHERE ${scope} AND (t.type IN ('income','expense','refund','split') OR (t.type='transfer' AND t.fee>0))
        AND t."transactionDate">=${boundary(comparison.start, timezone)} AND t."transactionDate"<${end}
        GROUP BY 1, 2, 3
        ORDER BY 1, 2, 3`;
      const latest = await tx.$queryRaw<RecentRow[]>`
        SELECT t.id, t.description, ${day} AS date, t.type, t.amount,
               t.currency, a.name AS account, t."categoryId"
        FROM "Transaction" t JOIN "Account" a ON (t."accountId"=a.id OR t."destinationId"=a.id) AND t."userId"=a."userId"
        WHERE ${scope} AND t."transactionDate">=${start} AND t."transactionDate"<${end}
        ORDER BY t."transactionDate" DESC,t.id DESC LIMIT 8`;
      const recent = latest.map(({ categoryId, amount, ...item }) => ({
        ...item,
        amount: amount.toFixed(4),
        category: categoryId ? (categories.get(categoryId) ?? null) : null,
      }));
      const metrics = activity(rows, range, comparison, categories);
      // Only infer period balance movement for fully reconciled accounts with a previous entry.
      // Conservatively suppress movement when ledger activity differs from net savings.
      const history = await tx.$queryRaw<{ id: string; reconciled: boolean }[]>`
        SELECT a.id, bool_and(t.type IN ('expense','income') AND t.currency=a.currency)
        AND min(t."transactionDate")<${start}
        AND a."openingBalance"+sum(CASE WHEN t.type='income' THEN t.amount ELSE -t.amount END)=a."currentBalance" AS reconciled
        FROM "Account" a JOIN "Transaction" t ON t."accountId"=a.id AND t."userId"=a."userId"
        WHERE t."deletedAt" IS NULL AND a."userId"=${userId} AND a.id IN (${accountIds})
        GROUP BY a.id`;
      const complete =
        selected.every((a) => a.isActive) &&
        selected.length > 0 &&
        history.length === selected.length &&
        history.every((item) => item.reconciled);
      return {
        currency,
        timezone,
        today,
        range,
        comparison,
        options,
        recent,
        ...balances(selected.filter((a) => a.isActive)),
        ...metrics,
        balanceChange: complete ? metrics.totals.net : null,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
