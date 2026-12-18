import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test, after, before } from "node:test";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { activity, balances } from "../dist/dashboard/calculations.js";
import { filters, periods, localToday } from "../dist/dashboard/periods.js";
import { buildDemo } from "../prisma/demo.mjs";

const Decimal = Prisma.Decimal;
const ranges = periods({ period: "month" }, "2024-03-31");
function row(type, value, day = "2024-03-01", categoryId = null) {
  return { type, day, categoryId, amount: new Decimal(value) };
}
function calculate(...rows) {
  return activity(rows, ranges.range, ranges.comparison, new Map());
}

test("precise income and expenses exclude transfers, use prior percentage and daily groups", () => {
  const result = calculate(
    row("income", "0.10"),
    row("income", "0.20"),
    row("transfer", "9999"),
    row("expense", "0.10"),
    row("income", "0.2", "2024-02-29"),
  );
  assert.deepEqual(result.totals, {
    income: "0.3000",
    expense: "0.1000",
    net: "0.2000",
    rate: "66.67",
  });
  assert.equal(result.change.income, "50.00");
  assert.equal(result.change.expense, null);
  assert.equal(result.daily.length, 31);
  assert.equal(result.daily[0].expense, "0.1000");
  assert.equal(result.daily[1].expense, "0.0000");
});
test("zero income preserves negative savings and never invents percentages", () => {
  const result = calculate(row("expense", "23.9876"));
  assert.equal(result.totals.net, "-23.9876");
  assert.equal(result.totals.rate, null);
  assert.equal(result.previous, null);
  assert.equal(result.categories[0].category, null);
  assert.equal(result.categories[0].share, "100.00");
  assert.equal(calculate(row("income", "20"), row("expense", "30")).totals.rate, "-50.00");
});
test("category ranking, average, peak and monthly totals include zero months", () => {
  const { range, comparison } = periods({ period: "three" }, "2024-04-15");
  const rows = [row("expense", "2", "2024-01-01", "x"), row("expense", "1", "2024-03-31")];
  const result = activity(rows, range, comparison, new Map([["x", { name: "Custom" }]]));
  assert.equal(result.categories[0].share, "66.67");
  assert.equal(result.categories[1].share, "33.33");
  assert.equal(result.peak.date, "2024-01-01");
  assert.equal(result.average, "1.0000");
  assert.deepEqual(
    result.monthly.map((m) => m.expense),
    ["2.0000", "0.0000", "1.0000"],
  );
});
test("large signed current balances retain all four decimals", () => {
  const data = balances(
    ["999999999999999.9999", "999999999999999.9999", "-123.1234"].map((value) => ({
      currentBalance: new Decimal(value),
    })),
  );
  assert.equal(data.balance, "1999999999999876.8764");
});
test("calendar labels, Monday week, leap days and previous complete periods", () => {
  assert.equal(localToday("Asia/Kolkata", new Date("2026-01-31T18:30Z")), "2026-02-01");
  assert.equal(localToday("America/New_York", new Date("2026-01-31T18:30Z")), "2026-01-31");
  assert.deepEqual(ranges.comparison, { start: "2024-02-01", end: "2024-02-29" });
  assert.equal(periods({ period: "week" }, "2024-03-03").range.start, "2024-02-26");
  assert.equal(periods({ period: "lastYear" }, "2024-03-03").range.start, "2023-01-01");
  assert.equal(periods({ period: "six" }, "2024-03-03").range.start, "2023-09-01");
});
test("invalid dates, overlong ranges and user authority are rejected", () => {
  for (const input of [
    { userId: "other" },
    { period: "custom", start: "2024-02-30", end: "2024-04-01" },
    { period: "custom", start: "2024-03-01", end: "2024-02-29" },
    { period: "custom", start: "2024-01-01", end: "2025-01-01" },
  ]) {
    assert.equal(filters.safeParse(input).success, false);
  }
});
test("repeatable demo relationships reconcile all balances across thirteen calendar months", () => {
  const demo = buildDemo("unit", "2026-12-15");
  assert.deepEqual(demo, buildDemo("unit", "2026-12-15"));
  assert.equal(demo.accounts.length, 5);
  assert.equal(demo.categories.length, 25);
  assert.equal(demo.transactions.length, 192);
  assert.equal(
    new Set(demo.transactions.map((t) => t.transactionDate.toISOString().slice(0, 7))).size,
    13,
  );
  for (const account of demo.accounts) {
    let balance = new Decimal(account.openingBalance);
    for (const tx of demo.transactions.filter((item) => item.accountId === account.id)) {
      assert.ok(demo.categories.find((c) => c.id === tx.categoryId && c.type === tx.type));
      balance = tx.type === "income" ? balance.plus(tx.amount) : balance.minus(tx.amount);
    }
    assert.ok(balance.eq(account.currentBalance));
  }
});

if (!process.env.TEST_DATABASE_URL) {
  test.skip("Dashboard HTTP suite needs TEST_DATABASE_URL", () => {});
} else {
  const db = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1"].includes(db.hostname) &&
      db.pathname === "/finsight_test" &&
      !db.search,
  );
  Object.assign(process.env, {
    DATABASE_URL: db.href,
    NODE_ENV: "test",
    SESSION_SECRET: randomUUID(),
  });
  const { app } = await import("../dist/app.js");
  const { hashToken } = await import("../dist/security.js");
  const { prisma } = await import("../dist/db.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1/dashboard?";
  const id = randomUUID(),
    other = randomUUID();
  const filter = "period=custom&start=2024-03-10&end=2024-03-10";
  async function get(params = "", token = id, status = 200) {
    const res = await fetch(base + params, { headers: { cookie: "finsight_session=" + token } });
    assert.equal(res.status, status);
    return (await res.json()).data;
  }
  before(async () => {
    for (const userId of [id, other]) {
      await prisma.user.create({
        data: {
          id: userId,
          email: userId + "@example.test",
          name: "Account owner",
          preference: { create: { timezone: "America/New_York" } },
          sessions: {
            create: {
              tokenHash: hashToken(userId),
              csrfHash: hashToken(userId),
              expiresAt: new Date(Date.now() + 600000),
            },
          },
        },
      });
    }
    await prisma.account.createMany({
      data: [
        { id, userId: id, name: "INR", accountType: "bank", currentBalance: "17" },
        {
          id: id + "usd",
          userId: id,
          name: "USD",
          accountType: "bank",
          currency: "USD",
          currentBalance: "200",
        },
        {
          id: id + "card",
          userId: id,
          name: "Card",
          accountType: "credit_card",
          currentBalance: "-5",
        },
      ],
    });
    const transactions = [
      ["2024-03-10T04:59:59.999Z", "income", "4", id],
      ["2024-03-10T05:00:00Z", "income", "20", id],
      ["2024-03-11T03:59:59.999Z", "expense", "3", id],
      ["2024-03-11T04:00:00Z", "income", "80", id],
      ["2024-03-10T12:00:00Z", "transfer", "90", id],
      ["2024-03-10T12:00:00Z", "expense", "5", id + "card"],
      ["2024-03-10T12:00:00Z", "income", "200", id + "usd"],
    ];
    await prisma.transaction.createMany({
      data: transactions.map(([instant, type, amount, accountId]) => ({
        userId: id,
        accountId,
        currency: accountId.endsWith("usd") ? "USD" : "INR",
        transactionDate: new Date(instant),
        type,
        amount,
        description: "Original description",
      })),
    });
  });
  after(async () => {
    server.close();
    await prisma.user.deleteMany({ where: { id: { in: [id, other] } } });
    await prisma.$disconnect();
  });
  test("authentication and filter ownership enforced", async () => {
    await get("", "invalid", 401);
    await get("account=" + id, other, 400);
    await get("userId=" + id, other, 400);
    await get("account=missing", id, 400);
    await get("currency=USD&account=" + id, id, 400);
  });
  test("empty user receives no other accounts, transactions or totals", async () => {
    const response = await get(filter, other);
    assert.equal(response.balance, "0.0000");
    assert.deepEqual(response.options, []);
    assert.deepEqual(response.recent, []);
    assert.equal(response.totals.rate, null);
  });
  test("DST boundary uses the real 23-hour day, transfers appear only in recent list", async () => {
    const result = await get(filter);
    assert.equal(result.totals.income, "20.0000");
    assert.equal(result.totals.expense, "8.0000");
    assert.equal(result.previous.income, "4.0000");
    assert.equal(result.balance, "12.0000");
    assert.equal(result.recent.length, 4);
    assert.equal(result.balanceChange, null);
  });
  test("currency and account filters isolate balances, income and expenses", async () => {
    const usd = await get(filter + "&currency=USD");
    assert.equal(usd.totals.income, "200.0000");
    assert.equal(usd.balance, "200.0000");
    const card = await get(filter + "&account=" + id + "card");
    assert.equal(card.balance, "-5.0000");
    assert.equal(card.totals.rate, null);
    assert.equal(card.totals.net, "-5.0000");
  });

  test("seeding twice preserves the original demo and refuses an unrelated user", async () => {
    const email = randomUUID() + "@example.test";
    const script = fileURLToPath(new URL("../prisma/seed.mjs", import.meta.url));
    async function seed(demoEmail) {
      return promisify(execFile)(process.execPath, [script], {
        env: {
          ...process.env,
          DEMO_EMAIL: demoEmail,
          DEMO_DATE: "2026-12-15",
          SEED_DEMO_PASSWORD: randomUUID(),
        },
      });
    }
    try {
      await seed(email);
      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      await seed(email);
      const repeated = await prisma.user.findUniqueOrThrow({
        where: { email },
        include: { _count: { select: { accounts: true, transactions: true, categories: true } } },
      });
      assert.equal(repeated.passwordHash, user.passwordHash);
      assert.equal(
        await prisma.notification.count({
          where: { userId: user.id, eventKey: { startsWith: "demo:" } },
        }),
        32,
      );
      assert.equal(await prisma.budget.count({ where: { userId: user.id } }), 12);
      assert.equal(await prisma.savingsGoal.count({ where: { userId: user.id } }), 7);
      assert.equal(await prisma.goalEntry.count({ where: { userId: user.id } }), 18);
      assert.equal(
        await prisma.notification.count({
          where: { userId: user.id, priority: "URGENT", event: "mfaDisabled" },
        }),
        1,
      );
      assert.deepEqual(repeated._count, { accounts: 6, transactions: 210, categories: 26 });
      const mismatches = await prisma.$queryRaw`
 SELECT a.id FROM "Account" a LEFT JOIN "Transaction" t ON
 (a.id=t."accountId" OR a.id=t."destinationId") AND t."deletedAt" IS NULL
 WHERE a."userId"=${user.id} GROUP BY a.id
 HAVING a."currentBalance"<>a."openingBalance"+coalesce(sum(CASE WHEN t."destinationId"=a.id OR t.type IN ('refund','income','increase') THEN t.amount ELSE -t.amount-t.fee END),0)`;
      assert.deepEqual(mismatches, []);
      assert.equal(await prisma.tag.count({ where: { userId: user.id } }), 10);
      for (const [type, count] of [
        ["transfer", 8],
        ["split", 5],
        ["refund", 5],
      ])
        assert.equal(await prisma.transaction.count({ where: { userId: user.id, type } }), count);
      await assert.rejects(seed(other + "@example.test"), /different user/);
      assert.equal(
        (await prisma.user.findUniqueOrThrow({ where: { id: other } })).passwordHash,
        null,
      );
    } finally {
      await prisma.user.deleteMany({ where: { email } });
    }
  });

  async function call(
    path,
    body,
    method = "POST",
    status = method === "POST" ? 201 : 200,
    token = id,
    key = randomUUID(),
    csrf = token,
  ) {
    const response = await fetch(base.split("dashboard?")[0] + path, {
      method,
      headers: {
        cookie: "finsight_session=" + token + "; finsight_csrf=" + token,
        "x-csrf-token": csrf,
        "content-type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, path + " " + JSON.stringify(result.error));
    return result.data;
  }
  const endpoint = "ledger/transactions";
  const expense = {
    accountId: id,
    currency: "INR",
    date: "2024-03-10",
    amount: "10",
    description: "Test",
    type: "expense",
  };
  const balance = async (account = id) =>
    (await prisma.account.findUniqueOrThrow({ where: { id: account } })).currentBalance.toString();
  test("CSRF and foreign accounts rejected", async () => {
    await call(endpoint, expense, "POST", 403, id, randomUUID(), "wrong");
    await call(endpoint, expense, "POST", 400, other);
  });
  test("concurrent postings, move, soft deletion, restoration and replay reconcile", async () => {
    const key = randomUUID();
    const [a, b, c] = await Promise.all([
      call(endpoint, expense, "POST", 201, id, key),
      call(endpoint, expense, "POST", 201, id, key),
      call(endpoint, expense),
    ]);
    assert.equal(a.id, b.id);
    assert.equal(await balance(), "-3");
    const path = endpoint + "/" + a.id;
    await call(path, { ...expense, accountId: id + "card", amount: "7" }, "PATCH");
    assert.equal(await balance(), "7");
    assert.equal(await balance(id + "card"), "-12");
    await call(path, {}, "DELETE");
    await call(path + "/restore", {});
    assert.equal(await balance(id + "card"), "-12");
    await call("ledger/bulk", { ids: [a.id, c.id], remove: true });
    assert.equal(await balance(), "17");
    assert.equal(await balance(id + "card"), "-5");
  });
  test("transfer fee only in reports, edit rollback, delete both sides", async () => {
    const transfer = { ...expense, type: "transfer", destinationId: id + "card", fee: "1" };
    const row = await call(endpoint, transfer);
    const path = endpoint + "/" + row.id;
    assert.equal((await get(filter)).totals.expense, "9.0000");
    await call(path, { ...transfer, amount: "20" }, "PATCH");
    await call(path, { ...transfer, destinationId: id + "usd" }, "PATCH", 400);
    assert.equal(await balance(), "-4");
    assert.equal(await balance(id + "card"), "15");
    await call(path, {}, "DELETE");
    assert.equal(await balance(), "17");
    assert.equal(await balance(id + "card"), "-5");
  });
  test("split exact amounts, category and tag ownership and archived history", async () => {
    const cat = await call("ledger/categories", { name: "Food", type: "expense" });
    const tag = await call("ledger/tags", { name: "Travel" });
    const splits = ["6.0001", "3.9999"].map((amount) => ({ amount, categoryId: cat.id }));
    const input = { ...expense, type: "split", splits, tags: [tag.id] };
    await call(endpoint, { ...input, amount: "11" }, "POST", 400);
    const row = await call(endpoint, input);
    await call("ledger/categories", { ...cat, isActive: false });
    await call("accounts/" + id, { isActive: false }, "PATCH");
    const data = await get(filter);
    assert.equal(data.balance, "-5.0000");
    assert.equal(data.totals.expense, "18.0000");
    assert.equal(data.categories.find((c) => c.category?.name === "Food").amount, "10.0000");
    await call("accounts/" + id, { isActive: true }, "PATCH");
    await call(endpoint + "/" + row.id, {}, "DELETE");
    await call("ledger/tags", { id: tag.id, name: "Trip", isActive: false });
  });
  test("linked partial refund and cumulative cap", async () => {
    const original = await call(endpoint, expense);
    const refund = { ...expense, type: "refund", originalId: original.id, amount: "6" };
    const row = await call(endpoint, refund);
    await call(endpoint, refund, "POST", 400);
    assert.equal((await get(filter)).totals.expense, "12.0000");
    assert.equal(await balance(), "13");
    await call(endpoint + "/" + original.id, {}, "DELETE", 409);
    await call(endpoint + "/" + row.id, {}, "DELETE");
    await call(endpoint + "/" + original.id, {}, "DELETE");
  });
  test("private receipts and scoped paginated search", async () => {
    const row = await call(endpoint, expense);
    const file = {
      transactionId: row.id,
      base64: Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\n%%EOF").toString("base64"),
    };
    await call("ledger/receipts", file, "POST", 404, other);
    const receipt = await call("ledger/receipts", file);
    await call("ledger/receipts/" + receipt.id, undefined, "GET", 404, other);
    await call("ledger/receipts/" + receipt.id, {}, "DELETE");
    assert.equal((await call(endpoint + "?q=Test&min=9", undefined, "GET")).total, 1);
    await call(endpoint + "/" + row.id, {}, "DELETE");
  });
  test("import preview, rollback on invalid account, duplicates and batch replay", async () => {
    const batch = { rows: [expense], preview: false };
    await call(
      "ledger/import",
      { ...batch, rows: [expense, { ...expense, accountId: other }] },
      "POST",
      400,
    );
    assert.equal(await balance(), "17");
    const key = randomUUID();
    for (let i = 0; i < 2; i++) await call("ledger/import", batch, "POST", 201, id, key);
    assert.equal(await balance(), "7");
    const preview = await call("ledger/import", {
      rows: [expense, { ...expense, description: "Different" }],
      preview: true,
    });
    assert.deepEqual(
      preview.issues.map((i) => i.kind),
      ["exact", "possible"],
    );
    await call("ledger/import", batch, "POST", 409);
  });

  test("200-row import, precise reconciliation, currency lock and server pagination", async () => {
    const { account } = await call("accounts", {
      name: "Reserve",
      currency: "INR",
      accountType: "cash",
      openingBalance: "500",
    });
    const rows = Array.from({ length: 200 }, (_, i) => ({
      ...expense,
      accountId: account.id,
      amount: "1." + String(i).padStart(4, "0"),
    }));
    const start = performance.now();
    const imported = await call("ledger/import", { rows, preview: false });
    const middle = performance.now();
    const page = await call(
      endpoint + "?accountId=" + account.id + "&page=10&sort=amount&order=asc",
      undefined,
      "GET",
    );
    console.info(
      "Ledger timings (ms), import and page",
      Math.round(middle - start),
      Math.round(performance.now() - middle),
    );
    assert.equal(imported.count, 200);
    assert.equal(page.total, 200);
    assert.equal(page.rows.length, 20);
    assert.equal(page.rows.at(-1).amount, "1.0199");
    assert.equal(await balance(account.id), "298.01");
    await call("accounts/" + account.id, { currency: "USD" }, "PATCH", 409);
    await call(endpoint, { ...expense, amount: "NaN" }, "POST", 400);
    await call(endpoint + "?min=9&max=1", undefined, "GET", 400);
  });

  test("bulk categorization and tags respect session ownership and avoid repeated tags", async () => {
    const account = (await call("accounts/" + id, undefined, "GET")).account;
    assert.equal(account.id, id);
    await call("accounts/" + id, undefined, "GET", 404, other);
    const tag = await call("ledger/tags", { name: "Checked" });
    const category = await call("ledger/categories", { name: "Groceries", type: "expense" });
    const row = await call(endpoint, expense);
    const batch = { ids: [row.id], tag: tag.id, categoryId: category.id };
    await call("ledger/bulk", batch, "POST", 400, other);
    await call("ledger/bulk", batch);
    await call("ledger/bulk", batch);
    const saved = await call(endpoint + "/" + row.id, undefined, "GET");
    assert.deepEqual(saved.tags, [tag.id]);
    assert.equal(saved.categoryId, category.id);
    await call("ledger/categories", { ...category, parentId: category.id }, "POST", 400);
  });

  test("account notifications are private, deduplicated and respect preferences", async () => {
    const url = "notifications";
    const input = { name: "Notification account", accountType: "cash", currency: "INR" };
    const key = randomUUID();
    await call("accounts", input, "POST", 201, id, key);
    await call("accounts", input, "POST", 201, id, key);
    const list = await call(url + "?category=accounts", undefined, "GET");
    assert.equal(list.items.filter((item) => item.event === "accountCreated").length, 2);
    assert.equal(list.items[0].action, "/accounts");
    assert.equal(list.items[0].metadata.accountName, input.name);
    const search = url + "?search=NoTiFiCaTiOn%20AcCoUnT&events=";
    assert.equal((await call(search, undefined, "GET")).total, 1);
    assert.equal((await call(search, undefined, "GET", 200, other)).total, 0);
    assert.equal((await call(search + "&priority=URGENT", undefined, "GET")).total, 0);
    assert.equal((await call(url + "?search=%25", undefined, "GET")).total, 0);
    assert.equal(
      (await call(url + "?priority=NORMAL&events=accountCreated", undefined, "GET")).total,
      2,
    );
    await call(url + "?priority=bad", undefined, "GET", 400);
    const { destinations, metadataSchema } = await import("../dist/notifications/service.js");
    assert.equal(destinations.safeParse("//example.com").success, false);
    assert.equal(metadataSchema.safeParse({ token: "sensitive" }).success, false);
    assert.equal(metadataSchema.safeParse({ accountName: "x".repeat(151) }).success, false);
    await call(url + "/preferences", { security: false }, "PATCH", 400);
    const path = url + "/" + list.items[0].id;
    await call(path, { action: "read" }, "PATCH", 404, other);
    await call(path, { action: "read" }, "PATCH");
    await call(path, { action: "unread" }, "PATCH");
    await call(url + "/read-all", {}, "POST", 200);
    assert.equal((await call(url + "/unread-count", undefined, "GET")).count, 0);
    await call(path, { action: "archive" }, "PATCH");
    await call(path, { action: "restore" }, "PATCH");
    await call(path, { action: "archive" }, "PATCH");
    assert.equal((await call(url + "?status=archived", undefined, "GET")).total, 1);
    await call(
      url + "/preferences",
      { accounts: false, transactions: true, system: true },
      "PATCH",
    );
    await call("accounts", { ...input, name: "Quiet account" });
    assert.equal((await call(url + "?category=accounts", undefined, "GET")).total, 1);
    assert.equal((await call(url, undefined, "GET", 200, other)).total, 0);
  });

  test("profile photos reject non-images and can be replaced and removed", async () => {
    const sharp = (await import("sharp")).default;
    const path = "users/avatar";
    const photo = await sharp({
      create: { width: 40, height: 40, channels: 3, background: "green" },
    })
      .png()
      .toBuffer();
    const payload = { base64: photo.toString("base64") };
    await call(path, { base64: "YWJj" }, "POST", 400);
    await call(path, payload, "POST", 403, id, randomUUID(), "wrong");
    const first = await call(path, payload);
    const second = await call(path, payload);
    assert.notEqual(first.version, second.version);
    await call(path, undefined, "GET", 404, other);
    const profile = await call("users/me", undefined, "GET");
    assert.ok(profile.user.avatarUrl.endsWith(second.version));
    await call(path, {}, "DELETE");
    assert.equal((await call("users/me", undefined, "GET")).user.avatarUrl, null);
  });
  test("budget scope, leap day, split shares, partial refund, transfer fee and historical replay", async () => {
    const root = await call("ledger/categories", { name: "Household", type: "expense" });
    const child = await call("ledger/categories", {
      name: "Household groceries",
      type: "expense",
      parentId: root.id,
    });
    const input = {
      name: "Monthly household",
      accountId: id,
      categoryId: root.id,
      currency: "INR",
      start: "2024-01-01",
      amount: "100",
      rollover: true,
    };
    const token = randomUUID();
    const b = await call("budgets", input, "POST", 201, id, token);
    assert.equal((await call("budgets", input, "POST", 201, id, token)).id, b.id);
    await call("budgets", input, "POST", 409);
    await call("budgets", { ...input, currency: "USD" }, "POST", 409);
    await call("budgets", input, "POST", 409, other);
    await call("budgets", { ...input, amount: "0" }, "POST", 400);
    await call("budgets", input, "POST", 403, id, randomUUID(), "bad");
    const path = "budgets/" + b.id;
    await call(path, undefined, "GET", 404, other);
    const read = () => call(path + "?date=2024-02-29", undefined, "GET");
    const tx = await call(endpoint, {
      ...expense,
      date: "2024-01-31",
      categoryId: child.id,
      amount: "80",
    });
    const feb = { ...expense, date: "2024-02-29", amount: "12.3456", categoryId: root.id };
    const purchase = await call(endpoint, feb);
    await call(endpoint, { ...feb, type: "refund", originalId: purchase.id, amount: "2.3456" });
    await call(endpoint, {
      ...expense,
      date: feb.date,
      type: "split",
      splits: [
        { categoryId: root.id, amount: "4" },
        { categoryId: child.id, amount: "6" },
      ],
    });
    const transfer = await call(endpoint, {
      ...expense,
      date: feb.date,
      type: "transfer",
      destinationId: id + "card",
      fee: "1",
    });
    const period = await read();
    assert.equal(period.limit, "120.0000");
    assert.equal(period.value, "20.0000");
    assert.equal(period.end, "2024-02-29");
    assert.equal((await call(path + "/transactions?date=2024-02-29", undefined, "GET")).length, 3);
    const custom = await call(path + "/duplicate", {
      ...input,
      name: "One day",
      start: feb.date,
      end: feb.date,
      rollover: false,
      categoryId: null,
    });
    const detail = () => call("budgets/" + custom.id, undefined, "GET");
    assert.equal((await detail()).value, "21.0000");
    await call(endpoint + "/" + transfer.id, {}, "DELETE");
    assert.equal((await detail()).value, "20.0000");
    await call(endpoint + "/" + transfer.id + "/restore", {});
    assert.equal((await detail()).value, "21.0000");
    await call(
      endpoint + "/" + tx.id,
      { ...expense, date: "2024-01-15", categoryId: root.id, amount: "105" },
      "PATCH",
    );
    assert.equal((await read()).carry, "0.0000");
    await call(
      endpoint + "/" + tx.id,
      { ...expense, date: "2024-01-15", accountId: id + "card", amount: "70" },
      "PATCH",
    );
    assert.equal((await read()).carry, "100.0000");
    await call(path, { ...input, amount: "130" }, "PATCH");
    assert.equal((await read()).base, "100.0000");
    await call(path + "/archive", {});
    assert.equal((await read()).status, "archived");
    await call(path + "/restore", {});
  });
  test("budget status, notifications and preference enforcement inside ledger writes", async () => {
    const { today } = await call("budgets", undefined, "GET");
    const category = await call("ledger/categories", { type: "expense", name: "Weekly meal" });
    const plan = {
      name: "Lunch",
      start: today,
      end: today,
      currency: "INR",
      categoryId: category.id,
      threshold: 65,
      amount: "100",
    };
    const b = await call("budgets", plan);
    const post = (amount) =>
      call(endpoint, { ...expense, date: today, amount, categoryId: category.id });
    for (const [v, status] of [
      ["65", "near"],
      ["1", "near"],
      ["34", "full"],
      ["0.0001", "exceeded"],
    ]) {
      await post(v);
      assert.equal((await call("budgets/" + b.id, undefined, "GET")).status, status);
    }
    const list = await call("notifications?category=budgets&search=lunch", undefined, "GET");
    assert.equal(list.total, 4);
    assert.ok(list.items.every((n) => n.action === "/budgets/" + b.id));
    await call(
      "notifications/preferences",
      {
        budgets: false,
        accounts: true,
        transactions: true,
        system: true,
        profile: true,
        goals: true,
      },
      "PATCH",
    );
    const muted = await call("budgets", { ...plan, name: "Quiet", accountId: id });
    assert.equal((await call("notifications?planId=" + muted.id, undefined, "GET")).total, 0);
  });
  test("goals preserve balances, lock competing withdrawals, allow correction and deduplicate reminders", async () => {
    const original = await balance();
    const { today } = await call("goals", undefined, "GET");
    const plan = {
      name: "Travel",
      category: "travel",
      currency: "INR",
      accountId: id,
      target: "100",
      initial: "40",
      planned: "20",
      deadline: today,
    };
    const { id: gid } = await call("goals", plan);
    const path = "goals/" + gid,
      post = path + "/contributions",
      read = () => call(path, undefined, "GET");
    await call(path, undefined, "GET", 404, other);
    await call(post, { day: today, amount: "1", withdrawal: false }, "POST", 404, other);
    assert.equal((await read()).required, "60.0000");
    const { reminders } = await import("../dist/planning/alerts.js");
    for (let i = 0; i < 2; i++) await prisma.$transaction((tx) => reminders(tx, id));
    assert.equal(
      (await call("notifications?planId=" + gid + "&events=goalReminder", undefined, "GET")).total,
      1,
    );
    const data = { amount: "35", day: today, withdrawal: false };
    const key = randomUUID();
    const [a, b] = await Promise.all([
      call(post, data, "POST", 201, id, key),
      call(post, data, "POST", 201, id, key),
    ]);
    assert.equal(a.entryId, b.entryId);
    await call(post, data);
    assert.equal((await read()).over, "10.0000");
    assert.equal((await read()).status, "completed");
    await call(post + "/" + a.entryId, { ...data, amount: "25" }, "PATCH");
    const attempts = await Promise.allSettled([
      call(post, { ...data, amount: "75", withdrawal: true }),
      call(post, { ...data, amount: "75", withdrawal: true }),
    ]);
    assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal((await read()).value, "25.0000");
    assert.equal((await read()).status, "active");
    await call(post, { ...data, amount: "26", withdrawal: true }, "POST", 409);
    await call(path + "/pause", {});
    await call(post, data, "POST", 409);
    await call(path + "/resume", {});
    await call(path, { ...plan, target: "25", initial: "0", deadline: null }, "PATCH");
    assert.equal((await read()).status, "completed");
    assert.equal((await read()).days, null);
    assert.equal(
      (await call("notifications?planId=" + gid + "&events=goalDone", undefined, "GET")).total,
      1,
    );
    await call(path + "/archive", {});
    await call(path + "/restore", {});
    assert.ok(
      (await call(post, undefined, "GET")).some((e) => e.id === a.entryId && e.correctedAt),
    );
    assert.equal(await balance(), original);
  });
}
