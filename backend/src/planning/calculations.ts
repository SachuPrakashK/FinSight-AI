import { Prisma, type Budget, type BudgetRevision, type SavingsGoal } from "@prisma/client";
import type { PlanCard, PlanPoint } from "@finsight/shared";
import { shift } from "../dashboard/periods.js";

export const D = Prisma.Decimal.clone({ precision: 50 });
export function month(day: string, n = 0) {
  const date = new Date(day.slice(0, 7) + "-01");
  date.setUTCMonth(date.getUTCMonth() + n);
  return date.toISOString().slice(0, 10);
}
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;
const months = (a: string, b: string) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 +
  Number(b.slice(5, 7)) -
  Number(a.slice(5, 7)) +
  1;
const money = (n: Prisma.Decimal) => n.toFixed(4);
const positive = (n: Prisma.Decimal) => D.max(0, n);
export function percent(value: Prisma.Decimal, limit: Prisma.Decimal) {
  return limit.gt(0) ? value.mul(100).div(limit).toFixed(2) : "0";
}
function point(
  day: string,
  base: Prisma.Decimal,
  carry: Prisma.Decimal,
  value: Prisma.Decimal,
): PlanPoint {
  const limit = base.add(carry),
    left = limit.sub(value);
  return {
    day,
    base: money(base),
    carry: money(carry),
    limit: money(limit),
    value: money(value),
    remaining: money(left),
    over: money(positive(left.neg())),
  };
}
export type Flow = { day: string; amount: Prisma.Decimal };
export type Definition = Budget & { revisions: BudgetRevision[] };
function identity(plan: Budget | SavingsGoal) {
  const { id, name, currency, accountId, notes, color, notify } = plan;
  return { id, name, currency, accountId, notes, color, notify, archived: !!plan.archivedAt };
}
export function budgetCard(
  b: Definition,
  flows: Flow[],
  today: string,
  report: string,
  detail = false,
): PlanCard {
  const monthly = !b.end;
  const start = monthly && report > b.start ? month(report) : b.start;
  const end = b.end ?? shift(month(start, 1), -1);
  const daily = new Map<string, Prisma.Decimal>(),
    totals = new Map<string, Prisma.Decimal>();
  for (const row of flows) {
    if (row.day < b.start || row.day > end) continue;
    const key = monthly ? month(row.day) : start;
    totals.set(key, (totals.get(key) ?? new D(0)).add(row.amount));
    if (row.day >= start) daily.set(row.day, (daily.get(row.day) ?? new D(0)).add(row.amount));
  }
  let carry = new D(0),
    rev = b.revisions[0]!,
    index = 0;
  const history: PlanPoint[] = [];
  for (let day = b.start; day <= start; day = month(day, 1)) {
    while (b.revisions[index + 1] && b.revisions[index + 1]!.effective <= day)
      rev = b.revisions[++index]!;
    if (!rev.rollover || (rev.reset && rev.effective === day)) carry = new D(0);
    const entry = point(day, new D(rev.amount), carry, positive(totals.get(day) ?? new D(0)));
    history.push(entry);
    if (day === start || !monthly) break;
    carry = positive(new D(entry.remaining));
  }
  const p = history.at(-1)!,
    value = new D(p.value),
    limit = new D(p.limit);
  const elapsed = Math.max(0, Math.min(days(start, end) + 1, days(start, today) + 1));
  const projected = elapsed >= 2 ? value.mul(days(start, end) + 1).div(elapsed) : null;
  const status = b.archivedAt
    ? "archived"
    : today < start
      ? "upcoming"
      : today > end
        ? "ended"
        : value.gt(limit)
          ? "exceeded"
          : value.eq(limit)
            ? "full"
            : value.mul(100).gte(limit.mul(rev.threshold))
              ? "near"
              : "healthy";
  const series: PlanPoint[] = [];
  let net = new D(0);
  if (detail)
    for (let day = start; day <= end && day <= today; day = shift(day, 1)) {
      net = net.add(daily.get(day) ?? 0);
      series.push(point(day, limit, new D(0), positive(net)));
    }
  return {
    ...identity(b),
    ...p,
    origin: b.start,
    start,
    end,
    monthly,
    categoryId: b.categoryId,
    category: b.categoryId ? "category" : "overall",
    threshold: rev.threshold,
    rollover: rev.rollover,
    priority: "NORMAL",
    planned: "0",
    paused: false,
    status,
    indicator: projected?.gt(limit) && today <= end ? "risk" : status,
    days: days(today, end),
    remaining: p.remaining,
    net: money(totals.get(start) ?? new D(0)),
    percent: percent(value, limit),
    required: null,
    average: null,
    estimate: null,
    gap: null,
    projected: projected ? money(projected) : null,
    elapsed,
    history: detail ? history.slice(-24) : [],
    series,
  };
}
export function goalCard(g: SavingsGoal, flows: Flow[], today: string, detail = false): PlanCard {
  const target = new D(g.target),
    plan = new D(g.planned);
  let saved = new D(0);
  const series: PlanPoint[] = [];
  for (const row of flows) {
    saved = saved.add(row.amount);
    if (detail) series.push(point(row.day, target, new D(0), saved));
  }
  const p = point(today, target, new D(0), saved);
  const left = positive(target.sub(saved)),
    done = left.eq(0);
  const due = g.deadline,
    remainingDays = due ? days(today, due) : null;
  const periods = due && due >= today ? months(today, due) : 0;
  const required = done
    ? new D(0)
    : periods
      ? left.div(periods).toDecimalPlaces(4, D.ROUND_CEIL)
      : null;
  const start = flows[0]?.day ?? today,
    elapsed = months(start, today);
  const avg = elapsed >= 2 && flows.length ? saved.div(elapsed) : null;
  const wait = avg?.gt(0) ? left.div(avg).ceil() : null;
  const estimate =
    due && !done && wait && wait.lt(1200) ? shift(month(today, wait.toNumber() + 1), -1) : null;
  const status = g.archivedAt ? "archived" : g.paused ? "paused" : done ? "completed" : "active";
  const indicator = done
    ? "achieved"
    : !due
      ? "open"
      : due < today
        ? "overdue"
        : remainingDays! <= 30
          ? "soon"
          : required && (avg ?? plan).lt(required)
            ? "behind"
            : "healthy";
  const history: PlanPoint[] = [];
  if (detail && flows.length) {
    const monthlyTotals = new Map<string, Prisma.Decimal>();
    for (const f of flows) {
      const key = month(f.day);
      monthlyTotals.set(key, (monthlyTotals.get(key) ?? new D(0)).add(f.amount));
    }
    for (let day = month(start); day <= today; day = month(day, 1)) {
      const total = monthlyTotals.get(day) ?? new D(0);
      history.push(point(day, plan, new D(0), total));
    }
  }
  return {
    ...identity(g),
    ...p,
    origin: start,
    categoryId: null,
    category: g.category,
    start,
    end: due,
    monthly: false,
    rollover: false,
    threshold: 0,
    priority: g.priority,
    planned: money(plan),
    paused: g.paused,
    status,
    indicator,
    days: remainingDays,
    remaining: money(left),
    net: p.value,
    percent: percent(saved, target),
    required: required ? money(required) : null,
    average: avg ? money(avg) : null,
    estimate,
    gap: required ? money(plan.sub(required)) : null,
    projected: null,
    elapsed,
    history: history.slice(-24),
    series: series.slice(-366),
  };
}
