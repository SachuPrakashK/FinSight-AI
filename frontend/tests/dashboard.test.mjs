import assert from "node:assert/strict";
import argon2 from "argon2";
import { randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright-core";
import { buildDemo } from "../../backend/prisma/demo.mjs";

if (!process.env.CHROME_PATH || !process.env.TEST_DATABASE_URL) {
  test.skip("Chromium dashboard needs CHROME_PATH and TEST_DATABASE_URL", () => {});
} else {
  const database = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1"].includes(database.hostname) &&
      database.pathname === "/finsight_test" &&
      !database.search,
  );
  const password = randomUUID();
  const id = randomUUID();
  const email = "qa-" + id.slice(0, 8) + "@example.test";
  const errors = [];
  async function capture(name) {
    if (process.env.QA_SCREENSHOTS)
      await page.screenshot({ path: "qa/4.1.1/" + name + ".png", fullPage: false });
  }
  let server, api, browser, page, base, prisma, token, csrf;
  const demo = buildDemo(id, "2026-12-15");
  const path = "**/api/v1/dashboard?*";
  const filter = (index) => page.locator(".finance-filters select").nth(index);
  async function change(index, value) {
    const response = page.waitForResponse((r) => r.url().includes("/dashboard?"));
    await filter(index).selectOption(value);
    assert.equal((await response).status(), 200);
    await page.locator(".metric.balance").waitFor();
  }
  async function authorize() {
    await page.context().addCookies([
      { name: "finsight_session", value: token, url: base, httpOnly: true },
      { name: "finsight_csrf", value: csrf, url: base },
    ]);
  }
  before(async () => {
    server = await createServer({
      root: fileURLToPath(new URL("../", import.meta.url)),
      cacheDir: "node_modules/.dashboard-vite",
      logLevel: "error",
      server: { host: "127.0.0.1", port: 5278 },
      plugins: [
        {
          name: "dashboard-api",
          configureServer(vite) {
            vite.middlewares.use((req, res, next) =>
              req.url.startsWith("/api/") ? api(req, res) : next(),
            );
          },
        },
      ],
    });
    await server.listen();
    base = server.resolvedUrls.local[0];
    Object.assign(process.env, {
      DATABASE_URL: database.href,
      FRONTEND_ORIGIN: new URL(base).origin,
      SESSION_SECRET: randomUUID(),
      NODE_ENV: "test",
    });
    api = (await import("../../backend/dist/app.js")).app;
    prisma = (await import("../../backend/dist/db.js")).prisma;
    const { hashToken } = await import("../../backend/dist/security.js");
    token = randomUUID();
    csrf = randomUUID();
    await prisma.user.create({
      data: {
        id,
        email,
        passwordHash: await argon2.hash(password),
        name: "Ananya",
        preference: { create: {} },
        sessions: {
          create: {
            tokenHash: hashToken(token),
            csrfHash: hashToken(csrf),
            expiresAt: new Date(Date.now() + 3600000),
          },
        },
      },
    });
    await prisma.account.createMany({ data: demo.accounts });
    await prisma.account.create({
      data: {
        userId: id,
        name: "USD wallet",
        accountType: "cash",
        currency: "USD",
        currentBalance: "90",
      },
    });
    await prisma.category.createMany({ data: demo.categories });
    await prisma.transaction.createMany({ data: demo.transactions });
    browser = await (
      process.env.QA_ENGINE === "firefox"
        ? firefox
        : process.env.QA_ENGINE === "webkit"
          ? webkit
          : chromium
    ).launch({
      executablePath: process.env.QA_ENGINE ? undefined : process.env.CHROME_PATH,
      headless: true,
    });
    page = await browser.newPage({ locale: "en-IN", reducedMotion: "reduce" });
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
    await authorize();
  });
  after(async () => {
    await browser?.close();
    await server?.close();
    if (prisma) {
      await prisma.user.deleteMany({ where: { id } });
      await prisma.$disconnect();
    }
  });
  test("dashboard loading, server failure and retry", async () => {
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(
      path,
      async (route) => {
        await pending;
        await route.fulfill({ status: 500, json: { error: { code: "INTERNAL_ERROR" } } });
      },
      { times: 1 },
    );
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.locator(".finance-loading").waitFor();
    release();
    await page.locator(".finance[role=alert]").waitFor();
    await page.getByText("Try again").click();
    await page.locator(".metric.balance").waitFor();
    assert.match(await page.locator(".finance-head").innerText(), /Ananya/);
  });
  test("custom period renders exact income, five Apex plots and signed account distribution", async () => {
    await filter(0).selectOption("custom");
    await page.fill("[name=start]", "2026-12-01");
    await page.fill("[name=end]", "2026-12-15");
    await page.locator(".finance-head form button").click();
    await page.waitForFunction(() => document.querySelectorAll(".apexcharts-canvas").length === 5);
    assert.match(await page.locator(".metric.income strong").innerText(), /88,500/);
    assert.equal(await page.locator(".axis.debt").count(), 1);
    assert.match(await page.locator(".transactions").innerText(), /Fibre broadband/);
    assert.equal(await page.locator(".flow .apexcharts-legend-series").count(), 2);
    await page.locator(".flow .apexcharts-legend-series").first().click();
    await page.locator(".flow .apexcharts-legend-series").first().click();
    await page.locator(".flow summary").click();
    assert.match(await page.locator(".flow .values").innerText(), /76,500/);
    await page.locator(".flow summary").click();
  });
  for (const lang of ["en", "hi"]) {
    test("responsive charts and preserved financial values in " + lang, async () => {
      await page.locator(".language-control select").selectOption(lang);
      await page.waitForSelector("html[lang=" + lang + "]");
      await page.evaluate(() => window.scrollTo(0, 0));
      for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 940 });
        await page.waitForTimeout(450);
        await page.waitForFunction(
          () => document.querySelectorAll(".apexcharts-canvas").length === 5,
        );
        const metrics = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          clipped: [
            ...document.querySelectorAll(".finance .panel,.metric,.finance-head,.mobile-nav-link"),
          ]
            .filter((el) => el.scrollWidth > el.clientWidth + 2)
            .map((el) => el.className),
          text: document.querySelector(".metric.income strong").textContent,
          wrapped: [...document.querySelectorAll(".entry .right strong")].some(
            (amount) => amount.offsetHeight > parseFloat(getComputedStyle(amount).lineHeight) + 2,
          ),
        }));
        if (process.env.QA_SCREENSHOTS && [360, 1440].includes(width))
          await page.screenshot({
            fullPage: true,
            path: "qa/4.1.1/dashboard-" + lang + width + ".png",
          });
        assert.ok(metrics.overflow <= 0, JSON.stringify({ width, metrics }));
        assert.deepEqual(metrics.clipped, [], String(width));
        assert.match(metrics.text, /88,500/);
        assert.equal(metrics.wrapped, false, "Unexpected wrapped amount at " + width);
      }
    });
  }
  test("account and currency scopes change values, empty activity and refresh", async () => {
    await page.locator(".language-control select").selectOption("en");
    await page.waitForSelector("html[lang=en]");
    await page.waitForSelector("html[lang=en]");
    await change(1, demo.accounts[4].id);
    assert.equal(await page.locator(".account-row").count(), 1);
    assert.match(await page.locator(".metric.balance strong").innerText(), /-/);
    await change(2, "USD");
    assert.match(await page.locator(".metric.balance strong").innerText(), /90/);
    await page.locator(".finance>.quiet").waitFor();
    await change(2, "INR");
    await change(0, "six");
    await page.locator(".daily .pager").waitFor();
    const refreshed = page.waitForResponse((r) => r.url().includes("dashboard?"));
    await page.locator(".finance-filters button").click();
    await refreshed;
    assert.deepEqual(errors, []);
  });
  test("logout removes protected content and session access", async () => {
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.locator(".finance-filters select").first().selectOption("month");
    await page.locator(".metric.balance").waitFor();
    if (await page.locator(".mobile-menu").isVisible()) await page.locator(".mobile-menu").click();
    await page.locator(".sidebar-footer button").click();
    await page.waitForURL("**/login");
    assert.equal(await page.locator(".metric").count(), 0);
    assert.equal((await page.request.get(base + "api/v1/dashboard")).status(), 401);
    // Re-enter the same still-fresh query key without reloading the app.
    await prisma.account.update({
      where: { id: demo.accounts[0].id },
      data: { currentBalance: "999999" },
    });
    const fresh = page.waitForResponse((r) => r.url().includes("/dashboard?period=month"));
    await page.fill("[name=email]", email);
    await page.fill("[name=password]", password);
    await page.locator(".auth-submit").click();
    assert.equal((await fresh).status(), 200);
    await page.locator(".account-row").first().waitFor();
    assert.match(await page.locator(".accounts").innerText(), /9,99,999/);
  });

  test("create account and category through authenticated forms", async () => {
    page.setDefaultTimeout(7000);
    for (const [section, name] of [
      ["accounts", "Weekend cash"],
      ["categories", "Weekend dining"],
    ]) {
      await page.goto(base + section);
      await page.locator(".ledger header .primary").first().click();
      await page.fill("dialog [name=name]", name);
      await capture(section + "-form");
      await page.click("dialog .primary");
      await page.locator("article").getByText(name).waitFor();
    }
  });
  test("transaction form, details, edit, search and pagination", async () => {
    await page.goto(base + "transactions");
    await page.locator(".ledger .plain").first().waitFor();
    const secondPage = page.waitForResponse((response) =>
      response.url().includes("/ledger/transactions?page=2"),
    );
    await page.locator(".ledger").getByText("Next", { exact: true }).click();
    assert.equal((await secondPage).status(), 200);
    await page.waitForURL("**page=2");
    // The URL changes before the second page of ledger records has loaded.
    await page.locator(".book .plain").first().waitFor();
    await page.locator(".ledger footer").getByText("Previous", { exact: true }).waitFor();
    await page.locator(".ledger header .primary").click();
    await page.fill("dialog [name=description]", "=Weekend meal");
    await page.fill("dialog [name=amount]", "125.25");
    await page.click("dialog .primary");
    await page.locator("dialog").waitFor({ state: "hidden" });
    await page.fill(".ledger input[type=search]", "Weekend meal");
    await page
      .locator(".plain")
      .getByText("=Weekend meal")
      .or(page.getByText("=Weekend meal", { exact: true }))
      .first()
      .click();
    await page.locator("dialog").getByText("Edit", { exact: true }).click();
    await page.fill("dialog [name=amount]", "130");
    await page.click("dialog .primary");
    await page.locator("dialog").waitFor({ state: "hidden" });
    assert.match(await page.locator(".book").innerText(), /130/);
  });
  test("CSV export escapes formulas and preview reports invalid rows", async () => {
    await page.locator(".ledger header").getByText("Export", { exact: true }).click();
    const downloaded = page.waitForEvent("download");
    await page.locator("dialog").getByText("Filtered", { exact: true }).click();
    const file = await downloaded;
    const { readFile } = await import("node:fs/promises");
    assert.match(await readFile(await file.path(), "utf8"), /'=Weekend meal/);
    await page.locator(".ledger header").getByText("Import", { exact: true }).click();
    await page.setInputFiles("dialog input[type=file]", {
      name: "sample.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "date,description,amount,currency,type\n2026-12-01,Sample,abc,INR,expense",
      ),
    });
    await page.click("dialog form button");
    await page.locator("dialog [role=alert]").waitFor();
    await page.setInputFiles("dialog input[type=file]", {
      name: "valid.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "date,description,amount,currency,type\n2026-12-01,Sample,9.4321,INR,expense",
      ),
    });
    await page.selectOption("dialog [name=accountId]", demo.accounts[0].id);
    await page.click("dialog form button");
    page.once("dialog", (dialog) => dialog.accept());
    await page.click("dialog .primary");
    await page.getByText("Rows imported 1").waitFor();
    await page.keyboard.press("Escape");
  });
  test("transfer, split and refund fields and multilingual ledger widths", async () => {
    await page.goto(base + "transactions");
    await page.locator(".ledger .plain").first().waitFor();
    await page.locator(".ledger header .primary").click();
    for (const [type, field] of [
      ["transfer", "destinationId"],
      ["split", "splits.0.amount"],
      ["refund", "originalId"],
    ]) {
      await page.selectOption("dialog [name=type]", type);
      if (type === "split") await capture("split");
      await page.locator('dialog [name="' + field + '"]').waitFor();
    }
    await page.keyboard.press("Escape");
    for (const lang of ["en", "hi"]) {
      await page.setViewportSize({ width: 1440, height: 940 });
      await page.locator(".language-control select").selectOption(lang);
      await page.waitForSelector("html[lang=" + lang + "]");
      for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 940 });
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          lang + width,
        );
      }
    }
    assert.deepEqual(errors, []);
  });
  test("profile edits synchronize and the notification panel supports keyboard dismissal", async () => {
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.goto(base + "profile");
    await page.locator(".language-control select").selectOption("en");
    await page.locator(".profile-page input[name=name]").fill("FinSight QA");
    await page.locator(".profile-page form button").click();
    await page.locator(".sidebar-footer").getByText("FinSight QA").waitFor();
    await page.reload();
    assert.equal(await page.locator(".profile-page input[name=name]").inputValue(), "FinSight QA");
    await page.locator(".language-control select").selectOption("en");
    await page.waitForSelector("html[lang=en]");
    await page.locator(".notification-trigger").click();
    const panel = page.getByRole("dialog", { name: "Notifications" });
    await panel.getByText("Profile updated").waitFor();
    await capture("notification-popup");
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  });
  test("profile menu, settings persistence, upload preview, removal and notification history", async () => {
    page.setDefaultTimeout(15000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(base + "profile");
    await page.locator(".profile-menu summary").click();
    await page.locator(".profile-menu nav").waitFor();
    await capture("profile-menu");
    await page.keyboard.press("Escape");
    await page.locator(".profile-menu nav").waitFor({ state: "hidden" });
    await page.locator("[name=preferredCurrency]").fill("USD");
    await page.locator(".language-control select").selectOption("hi");
    await page.waitForSelector("html[lang=hi]");
    await page.waitForFunction(
      () => document.querySelector("[name=preferredLanguage]").value === "hi",
    );
    await page.locator(".profile-page form button").click();
    await page.locator(".profile-page form + [role=status]").waitFor();
    await page.reload();
    assert.equal(await page.locator("[name=preferredCurrency]").inputValue(), "USD");
    await page.waitForSelector("html[lang=hi]");
    const editor = page.locator(".avatar-editor");
    const buffer = await editor.locator(".avatar").screenshot();
    await editor
      .locator("input")
      .setInputFiles({ name: "initials.png", mimeType: "image/png", buffer });
    await editor.locator("img").waitFor();
    await capture("preview-hi");
    await editor.locator("footer button").first().click();
    await page.locator(".profile-menu img").waitFor();
    await capture("profile-hi");
    await editor.locator("footer button:visible").click();
    await editor.locator("dialog[open]").waitFor();
    await capture("confirm-hi");
    await editor.locator("dialog button").last().click();
    await page.locator(".profile-menu img").waitFor({ state: "detached" });
    await capture("removed-hi");
    await page.setViewportSize({ width: 768, height: 980 });
    await page.locator("#preferences").scrollIntoViewIfNeeded();
    await capture("preferences-hi");
    await page.goto(base + "notifications");
    await page.locator(".notification-item").first().waitFor();
    await capture("notifications-hi");
    await page.locator(".notification-item").first().locator("button").last().click();
    await page.locator(".notification-center select").last().selectOption("archived");
    await page.locator(".notification-item").first().waitFor();
    await capture("archived-hi");
    await page.setViewportSize({ width: 375, height: 810 });
    await page.locator(".mobile-menu").click();
    await page.locator(".sidebar-open").waitFor();
    await page.waitForTimeout(350);
    await capture("mobile-menu-hi");
    await page.locator(".sidebar-footer a").click();
    await page.locator(".sidebar-open").waitFor({ state: "detached" });
    for (const lang of ["hi", "en"]) {
      await page.locator(".language-control select").selectOption(lang);
      await page.waitForSelector("html[lang=" + lang + "]");
      for (const route of [
        "profile",
        "notifications",
        "accounts",
        "categories",
        "transactions",
        "budgets",
        "goals",
      ]) {
        await page.goto(base + route);
        await page.locator("main h1").first().waitFor();
        if (["accounts", "categories", "transactions"].includes(route))
          await page.locator(".ledger header").first().waitFor();
        await page.waitForSelector("html[lang=" + lang + "]");
        if (route === "profile") {
          const toggle = page.getByRole("switch").first();
          await toggle.focus();
          const before = await toggle.isChecked();
          await toggle.press("Space");
          await page.locator("#preferences [role=status]").waitFor();
          await page.reload();
          await toggle.waitFor();
          assert.equal(await toggle.isChecked(), !before);
          await capture("photo-mobile-" + lang);
          await page.locator("#preferences").scrollIntoViewIfNeeded();
          await capture("settings-mobile-" + lang);
        }
        if (route === "notifications") {
          const search = page.locator(".notification-center input");
          const searched = page.waitForResponse(
            (response) =>
              response.url().includes("search=weekend+CASH") && response.status() === 200,
          );
          await search.fill("weekend CASH");
          await searched;
          await page.waitForFunction(
            () => document.querySelectorAll(".notification-item").length === 1,
          );
          await page
            .locator(".notification-item")
            .getByText(/Weekend cash/i)
            .first()
            .waitFor();
          assert.equal(await page.locator(".notification-item").count(), 1);
          await capture("search-" + lang);
          const center = page.locator(".notification-center");
          const item = center.locator(".notification-item");
          const filters = center.locator("select");
          assert.equal(await item.locator("a").getAttribute("href"), "/accounts");
          await filters.first().selectOption("accounts");
          await filters.nth(1).selectOption("NORMAL");
          await item.waitFor();
          await center.locator(":scope > button").click();
          await page.locator(".notification-badge").waitFor({ state: "detached" });
          await center.locator('[data-unread="false"]').waitFor();
          await item.locator("button").first().click();
          await center.locator('[data-unread="true"]').waitFor();
          await page.locator(".notification-badge").waitFor();
          await item.locator("button").first().click();
          await center.locator('[data-unread="false"]').waitFor();
          await item.locator("button").last().click();
          await center.locator(".notification-empty").waitFor();
          await filters.last().selectOption("archived");
          await item.locator("button").click();
          await center.locator(".notification-empty").waitFor();
          await filters.last().selectOption("all");
          await item.waitFor();
          await filters.first().selectOption("");
          await filters.nth(1).selectOption("");
          await search.fill("");
          const bell = page.locator(".notification-trigger");
          await bell.focus();
          await bell.press("Enter");
          const scroll = page.locator(".notification-scroll");
          await scroll.locator("article").first().waitFor();
          await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight));
          assert.ok(
            await scroll.evaluate(
              (el) =>
                el.scrollTop > 0 &&
                el.nextElementSibling.getBoundingClientRect().bottom <= innerHeight + 1 &&
                el.previousElementSibling.getBoundingClientRect().top >= 0,
            ),
          );
          await capture("popup-mobile-" + lang);
          await page.keyboard.press("Escape");
          await scroll.waitFor({ state: "hidden" });
          assert.ok(await bell.evaluate((el) => document.activeElement === el));
        }
        if (route === "transactions") {
          await page.locator(".ledger .plain").first().waitFor();
          await capture("ledger-mobile-" + lang);
          await page.locator(".ledger header .primary").click();
          await page.locator("dialog [name=amount]").fill("123.45");
          await page.locator("dialog [name=description]").fill("Weekend meal");
          assert.ok(
            await page.locator("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          );
          await capture("entry-mobile-" + lang);
          await page.keyboard.press("Escape");
          await page.locator(".ledger > footer button").first().click();
          await page.locator("dialog").waitFor();
          await capture("filters-" + lang);
          await page.keyboard.press("Escape");
        }
        for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          if (width === 1280) {
            const links = page.locator(".side-nav a");
            assert.equal(await links.count(), 6);
            assert.ok(
              await links.evaluateAll((nodes) =>
                nodes.every((el) => {
                  const r = el.getBoundingClientRect();
                  return (
                    r.width > 0 &&
                    r.top >= 0 &&
                    r.bottom <= innerHeight &&
                    el.scrollWidth <= el.clientWidth + 1
                  );
                }),
              ),
            );
          }
          if (
            [768, 1280].includes(width) &&
            ["transactions", "notifications", "profile"].includes(route)
          )
            await capture(route + "-" + lang + width);
          const bad = await page.evaluate(() =>
            [
              ...document.querySelectorAll(
                ".topbar-actions,main h1,main article,main form,.mobile-nav-link",
              ),
            ]
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width && (r.left < -1 || r.right > innerWidth + 1);
              })
              .map((el) => el.className),
          );
          assert.deepEqual(bad, [], route + lang + width);
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            route + lang + width,
          );
        }
        await page.setViewportSize({ width: 375, height: 810 });
      }
    }
  });
}
