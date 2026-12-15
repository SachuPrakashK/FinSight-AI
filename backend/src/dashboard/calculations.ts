import { Prisma } from "@prisma/client";
import type { Activity, CategoryLabel, Dashboard, DateSpan, Totals } from "@finsight/shared";
import { shift } from "./periods.js";

const Decimal = Prisma.Decimal.clone({ precision: 50, rounding: Prisma.Decimal.ROUND_HALF_UP });
export interface LedgerRow {
  day: string;
  type: string;
  amount: Prisma.Decimal;
  categoryId: string | null;
}
function empty() {
  return { income: new Decimal(0), expense: new Decimal(0) };
}
type Sums = ReturnType<typeof empty>;
function add(target: Sums, row: LedgerRow) {
  if (row.type === "income" || row.type === "expense")
    target[row.type] = target[row.type].plus(row.amount);
}
function serialize(sums: Sums) {
  return {
    income: sums.income.toFixed(4),
    expense: sums.expense.toFixed(4),
    net: sums.income.minus(sums.expense).toFixed(4),
  };
}
function percentage(value: Prisma.Decimal, total: Prisma.Decimal) {
  return total.isZero() ? null : value.times(100).div(total).toFixed(2);
}
function summarize(rows: LedgerRow[], span: DateSpan) {
  const totals = empty();
  const days = new Map<string, Sums>();
  const months = new Map<string, Sums>();
  const categories = new Map<string | null, Prisma.Decimal>();
  for (let day = span.start; day <= span.end; day = shift(day, 1)) {
    days.set(day, empty());
    const month = day.slice(0, 7) + "-01";
    if (!months.has(month)) months.set(month, empty());
  }
  for (const row of rows) {
    add(totals, row);
    add(days.get(row.day)!, row);
    add(months.get(row.day.slice(0, 7) + "-01")!, row);
    if (row.type === "expense") {
      const amount = categories.get(row.categoryId) ?? new Decimal(0);
      categories.set(row.categoryId, amount.plus(row.amount));
    }
  }
  function points(buckets: Map<string, Sums>): Activity[] {
    return Array.from(buckets, ([date, value]) => ({ date, ...serialize(value) }));
  }
  const rate = percentage(totals.income.minus(totals.expense), totals.income);
  return {
    totals: { ...serialize(totals), rate },
    days: points(days),
    months: points(months),
    categories,
  };
}
function compare(current: Totals, prior: Totals | null) {
  function delta(key: "income" | "expense" | "net") {
    if (!prior) return null;
    const before = new Decimal(prior[key]);
    // Absolute denominator keeps the direction meaningful for a negative savings baseline.
    return percentage(new Decimal(current[key]).minus(before), before.abs());
  }
  const rate =
    current.rate && prior?.rate ? new Decimal(current.rate).minus(prior.rate).toFixed(2) : null;
  return { income: delta("income"), expense: delta("expense"), net: delta("net"), rate };
}
export function activity(
  rows: LedgerRow[],
  range: DateSpan,
  comparison: DateSpan,
  labels: Map<string, CategoryLabel>,
) {
  const currentRows = rows.filter((row) => row.day >= range.start && row.day <= range.end);
  const priorRows = rows.filter((row) => row.day >= comparison.start && row.day <= comparison.end);
  const current = summarize(currentRows, range);
  const prior = priorRows.length ? summarize(priorRows, comparison) : null;
  const totals = current.totals;
  const previous = prior?.totals ?? null;
  const change = compare(totals, previous);
  const expenses = new Decimal(totals.expense);
  const categories = Array.from(current.categories, ([id, value]) => ({
    category: id ? (labels.get(id) ?? null) : null,
    amount: value.toFixed(4),
    share: percentage(value, expenses) ?? "0.00",
    previous: prior?.categories.get(id)?.toFixed(4) ?? null,
  })).sort((a, b) => new Decimal(b.amount).cmp(a.amount));
  const insights: Dashboard["insights"] = [];
  const net = new Decimal(totals.net);
  if (!net.isZero()) insights.push(net.isPositive() ? "surplus" : "deficit");
  if (currentRows.length && previous) {
    const direction = expenses.cmp(previous.expense);
    if (direction) insights.push(direction > 0 ? "spendingUp" : "spendingDown");
    if (change.rate && new Decimal(change.rate).gt(0)) insights.push("rateUp");
  }
  if (expenses.gt(0)) insights.push("leader");
  const monthly = current.months;
  const peak = expenses.gt(0)
    ? monthly.reduce((best, item) => (new Decimal(item.expense).gt(best.expense) ? item : best))
    : null;
  return {
    totals,
    previous,
    change,
    categories,
    insights,
    peak,
    average: peak ? expenses.div(monthly.length).toFixed(4) : null,
    daily: current.days,
    monthly,
    priorMonthly: prior?.months ?? [],
  };
}

interface AccountRow {
  id: string;
  name: string;
  accountType: string;
  currency: string;
  currentBalance: Prisma.Decimal;
  openingBalance: Prisma.Decimal;
}
export function balances(rows: AccountRow[]) {
  let balance = new Decimal(0);
  let maximum = new Decimal(0);
  for (const row of rows) {
    balance = balance.plus(row.currentBalance);
    maximum = Decimal.max(maximum, row.currentBalance.abs());
  }
  const accounts = rows.map(({ id, name, accountType, currency, currentBalance }) => ({
    id,
    name,
    accountType,
    currency,
    balance: currentBalance.toFixed(4),
    weight: percentage(new Decimal(currentBalance).abs(), maximum) ?? "0",
  }));
  return { balance: balance.toFixed(4), accounts };
}
