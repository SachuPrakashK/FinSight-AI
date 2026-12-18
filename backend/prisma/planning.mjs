import { Prisma } from "@prisma/client";
export async function seedPlanning(db, userId, today) {
  const date = (offset, days = 0) => {
    const d = new Date(today);
    if (offset !== null) d.setUTCMonth(d.getUTCMonth() + offset, 1);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const palette = ["#147155", "#946025", "#435dae", "#9c4666"];
  const budgets = [
    ["Monthly spending", null, "45000"],
    ["Groceries", 6, "5500"],
    ["Dining", 7, "500"],
    ["Transport", 8, "4000"],
    ["Shopping", 9, "6000"],
    ["Utilities", 10, "4500"],
    ["Healthcare", 11, "5000"],
    ["Entertainment", 12, "3000"],
    ["Education", 16, "6000"],
    ["Rent", 5, "22500"],
    ["Festival expenses", null, "15000"],
    ["Past travel", 19, "5000"],
  ];
  const goals = [
    ["Emergency fund", "emergency", 150000, 90000, 8],
    ["International trip", "travel", 100000, 42000, 0],
    ["New laptop", "electronics", 80000, 56000, 4],
    ["Home down payment", "home", 500000, 125000, null],
    ["Education fund", "education", 200000, 65000, -1],
    ["Festival shopping", "other", 25000, 25000, 1],
    ["New vehicle", "vehicle", 350000, 0, null],
  ];
  await db.$transaction(
    async (tx) => {
      const baseIds = [];
      for (const [i, [name, cat, amount]] of budgets.entries()) {
        const id = userId + "-b" + i;
        baseIds.push(id);
        const start = i === 10 ? date(1) : date(-5);
        await tx.budget.upsert({
          where: { id },
          update: {},
          create: {
            id,
            userId,
            name,
            currency: "INR",
            categoryId: cat === null ? null : userId + "-c" + cat,
            start,
            end: i === 10 ? date(2, -1) : null,
            color: palette[i % 4],
            archivedAt: i === 11 ? new Date(today) : null,
            revisions: { create: { amount, threshold: 80, rollover: i === 3, effective: start } },
          },
        });
      }
      for (const [i, [name, category, target, allocation, offset]] of goals.entries()) {
        const id = userId + "-g" + i;
        const parts = allocation ? [allocation / 2, allocation / 2 + 500, -500] : [];
        await tx.savingsGoal.upsert({
          where: { id },
          update: {},
          create: {
            id,
            userId,
            name,
            category,
            target,
            currency: "INR",
            planned: 5000,
            priority: ["HIGH", "NORMAL", "LOW"][i % 3],
            deadline: offset === null ? null : offset === 0 ? date(null, 10) : date(offset),
            color: palette[i % 4],
            paused: i === 2,
            achievedAt: allocation === target ? new Date(today) : null,
            entries: {
              create: parts.map((v, j) => ({
                id: id + "-" + j,
                amount: Math.abs(v),
                day: date(j - 3),
                withdrawal: v < 0,
              })),
            },
          },
        });
      }
      const alerts = [];
      const add = (event, category, planId, planName, amount, priority = "NORMAL") => {
        const i = alerts.length;
        alerts.push({
          userId,
          event,
          category,
          action: "/" + category + "/" + planId,
          metadata: { planId, planName, currency: "INR", amount: String(amount), period: date(0) },
          eventKey: "sample:" + event,
          priority,
          createdAt: new Date(today),
          readAt: i % 2 ? new Date(today) : null,
          archivedAt: i === 4 ? new Date(today) : null,
        });
      };
      const D = Prisma.Decimal;
      for (const i of [1, 2, 3]) {
        const id = baseIds[i],
          categoryId = userId + "-c" + budgets[i][1];
        const rows =
          await tx.$queryRaw`SELECT to_char("transactionDate"+interval '330 minutes','YYYY-MM') m,sum(CASE WHEN type='refund' THEN -amount ELSE amount END) total FROM "Transaction" WHERE "userId"=${userId} AND "categoryId"=${categoryId} AND "deletedAt" IS NULL AND type IN ('expense','refund') GROUP BY 1`;
        const at = (n) => rows.find((r) => r.m === date(n).slice(0, 7))?.total ?? new D(0);
        const amount = new D(budgets[i][2]);
        if (i === 3) {
          let carry = new D(0);
          for (let m = -5; m < 0; m++) carry = D.max(0, carry.plus(amount).minus(D.max(0, at(m))));
          if (carry.gt(0)) add("budgetCarry", "budgets", id, budgets[i][0], carry);
        } else if (at(0).gte(amount.mul("0.8")))
          add(
            at(0).gt(amount) ? "budgetOver" : "budgetNear",
            "budgets",
            id,
            budgets[i][0],
            at(0),
            "HIGH",
          );
      }
      for (const [event, i] of [
        ["goalDeposit", 0],
        ["goal50", 0],
        ["goalDone", 5],
        ["goalSoon", 1],
      ])
        add(event, "goals", userId + "-g" + i, goals[i][0], goals[i][3]);
      await tx.notification.createMany({ data: alerts, skipDuplicates: true });
    },
    { timeout: 30000 },
  );
}
