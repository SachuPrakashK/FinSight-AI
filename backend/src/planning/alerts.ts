import type { Prisma } from "@prisma/client";
import type { PlanCard } from "@finsight/shared";
import { recordNotification, notificationData, preferences } from "../notifications/service.js";
import { calendar, cards } from "./data.js";
import { month, D } from "./calculations.js";
import { shift } from "../dashboard/periods.js";

type Tx = Prisma.TransactionClient;
type Event = Parameters<typeof recordNotification>[2];
function fields(c: PlanCard, amount: string) {
  return { planId: c.id, planName: c.name, amount, currency: c.currency, period: c.start };
}
// Evaluate the user's preference once for each batch of scheduled or ledger-driven alerts.
async function batch(tx: Tx, userId: string, category: "budgets" | "goals") {
  const settings = await tx.userPreference.findUnique({ where: { userId } });
  const stored = preferences.safeParse(settings?.notificationPreferences ?? {});
  if (stored.success && !stored.data[category]) return;
  const rows: Prisma.NotificationCreateManyInput[] = [];
  return {
    add(c: PlanCard, event: Event, key: string, amount = c.value) {
      rows.push({ userId, ...notificationData(event, c.id + ":" + key, fields(c, amount)) });
    },
    async save() {
      if (rows.length) await tx.notification.createMany({ data: rows, skipDuplicates: true });
    },
  };
}
export function alert(
  tx: Tx,
  userId: string,
  c: PlanCard,
  event: Parameters<typeof recordNotification>[2],
  key: string,
  amount = c.value,
) {
  if (!c.notify || c.archived) return;
  return recordNotification(tx, userId, event, c.id + ":" + key, fields(c, amount));
}

export async function evaluateBudgets(tx: Tx, userId: string, scheduled = false) {
  const queue = await batch(tx, userId, "budgets");
  if (!queue) return;
  const { zone, today } = await calendar(tx, userId);
  const filter = { archivedAt: null, notify: true };
  const budgets = await cards(tx, userId, "budgets", today, zone, today, filter);
  for (const b of budgets) {
    if (b.status === "upcoming") continue;
    if (b.status === "ended") {
      if (scheduled) queue.add(b, "budgetEnded", b.start);
      continue;
    }
    const event = { near: "budgetNear", full: "budgetFull", exceeded: "budgetOver" } as const;
    if (b.status === "near" || b.status === "full" || b.status === "exceeded")
      queue.add(b, event[b.status], b.start + (b.status === "near" ? ":" + b.threshold : ""));
    if (!scheduled) continue;
    if ((b.days ?? 99) <= 3) queue.add(b, "budgetEnding", b.start);
    if (new D(b.carry).gt(0)) queue.add(b, "budgetCarry", b.start, b.carry);
  }
  if (scheduled && budgets.some((b) => b.monthly)) {
    const prev = shift(month(today), -1);
    for (const b of await cards(tx, userId, "budgets", today, zone, prev, filter)) {
      if (b.monthly && b.start <= prev) queue.add(b, "budgetEnded", b.start);
    }
  }
  await queue.save();
}
export async function goalEvents(tx: Tx, userId: string, g: PlanCard) {
  if (g.archived || g.paused) return;
  const pct = new D(g.value).mul(100);
  for (const n of [25, 50, 75] as const)
    if (pct.gte(new D(g.limit).mul(n))) await alert(tx, userId, g, `goal${n}`, "milestone");
  if (g.status === "completed") await alert(tx, userId, g, "goalDone", "milestone");
}
export async function reminders(tx: Tx, userId: string) {
  await evaluateBudgets(tx, userId, true);
  const queue = await batch(tx, userId, "goals");
  if (!queue) return;
  const { today, zone } = await calendar(tx, userId);
  for (const g of await cards(tx, userId, "goals", today, zone, today, {
    archivedAt: null,
    notify: true,
  })) {
    if (g.status !== "active") continue;
    if (g.end && g.days !== null && g.days <= 30)
      queue.add(g, g.days < 0 ? "goalLate" : "goalSoon", g.end);
    if (new D(g.planned).gt(0) && g.indicator !== "overdue")
      queue.add(g, "goalReminder", month(today), g.planned);
  }
  await queue.save();
}
