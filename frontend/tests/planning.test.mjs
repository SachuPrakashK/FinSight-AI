import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium, firefox, webkit } from "playwright-core";
import { buildDemo } from "../../backend/prisma/demo.mjs";
import { seedPlanning } from "../../backend/prisma/planning.mjs";

test(
  "planning workspace with populated ledger, bilingual layouts, budgets, goals and notifications",
  { skip: !process.env.CHROME_PATH || !process.env.TEST_DATABASE_URL },
  async (t) => {
    const url = new URL(process.env.TEST_DATABASE_URL);
    assert.ok(
      ["localhost", "127.0.0.1"].includes(url.hostname) &&
        url.pathname === "/finsight_test" &&
        !url.search,
    );
    let api;
    const server = await createServer({
      root: fileURLToPath(new URL("../", import.meta.url)),
      logLevel: "error",
      server: { host: "127.0.0.1", port: 5291 },
      plugins: [
        {
          name: "planning-api",
          configureServer(s) {
            s.middlewares.use((req, res, next) =>
              req.url.startsWith("/api/") ? api(req, res) : next(),
            );
          },
        },
      ],
    });
    await server.listen();
    t.after(() => server.close());
    const base = server.resolvedUrls.local[0];
    Object.assign(process.env, {
      DATABASE_URL: url.href,
      FRONTEND_ORIGIN: new URL(base).origin,
      SESSION_SECRET: randomUUID(),
      NODE_ENV: "test",
    });
    api = (await import("../../backend/dist/app.js")).app;
    const { prisma } = await import("../../backend/dist/db.js");
    const { hashToken } = await import("../../backend/dist/security.js");
    const { localToday } = await import("../../backend/dist/dashboard/periods.js");
    const id = randomUUID(),
      token = randomUUID(),
      csrf = randomUUID(),
      today = localToday("Asia/Kolkata");
    const demo = buildDemo(id, today);
    t.after(async () => {
      await prisma.user.deleteMany({ where: { id } });
      await prisma.$disconnect();
    });
    await prisma.user.create({
      data: {
        id,
        email: id + "@example.test",
        name: "Ananya Mehta",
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
    await prisma.category.createMany({ data: demo.categories });
    await prisma.transaction.createMany({ data: demo.transactions });
    const engine = { firefox, webkit, chromium }[process.env.QA_ENGINE] ?? chromium;
    const browser = await engine.launch({
      executablePath:
        process.env.QA_EXECUTABLE || (!process.env.QA_ENGINE ? process.env.CHROME_PATH : undefined),
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      reducedMotion: "reduce",
      viewport: { width: 1440, height: 980 },
    });
    page.setDefaultTimeout(12000);
    page.setDefaultNavigationTimeout(30000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.context().addCookies([
      { name: "finsight_session", value: token, url: base, httpOnly: true },
      { name: "finsight_csrf", value: csrf, url: base },
    ]);
    const shot = async (name) => {
      if (process.env.QA_SCREENSHOTS) await page.screenshot({ path: "qa/5/" + name + ".png" });
    };
    const go = async (path) => {
      await page.goto(base + path);
      await page.locator("main h1").first().waitFor();
    };
    const tile = page.locator(".plan-tile").first(),
      dialog = page.locator(".planning dialog");
    const save = async () => {
      await dialog.locator(".primary").click();
      await dialog.waitFor({ state: "detached" });
    };
    const verifyPlot = async () => {
      await page.waitForFunction(
        () => {
          const svg = document.querySelector(".plan-chart svg.apexcharts-svg");
          return (
            svg &&
            svg.getBoundingClientRect().width > 150 &&
            svg.getBoundingClientRect().right <=
              svg.closest(".plan-chart").getBoundingClientRect().right + 1 &&
            svg.querySelector(
              "path.apexcharts-bar-area, path.apexcharts-radialbar-area, .apexcharts-radial-series path",
            )
          );
        },
        undefined,
        { timeout: 8000 },
      );
    };
    const button = (name) => page.getByRole("button", { name, exact: true });
    await go("budgets");
    await page.getByText("No matching records yet.").waitFor();
    await shot("empty");
    await page.route("**/api/v1/budgets?*", (r) =>
      r.fulfill({ status: 503, json: { error: { code: "error" } } }),
    );
    await go("budgets");
    await page.locator(".planning button:not(.primary)").first().waitFor();
    await shot("error");
    await page.unroute("**/api/v1/budgets?*");
    await seedPlanning(prisma, id, today);
    for (const lang of ["en", "hi"]) {
      await page.locator(".language-control select").selectOption(lang);
      await page.waitForSelector("html[lang=" + lang + "]");
      for (const route of ["budgets", "goals"]) {
        await go(route);
        await tile.waitFor();
        await page.locator(".plan-chart .apexcharts-canvas").waitFor();
        for (const width of [320, 360, 375, 390, 414, 768, 1024, 1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 960 });
          await page.waitForTimeout(260);
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
            lang + route + width,
          );
          assert.ok(
            await page
              .locator(".plan-tile")
              .evaluateAll((tiles) => tiles.every((el) => el.scrollWidth <= el.clientWidth + 1)),
          );
          if ([360, 768, 1440].includes(width)) await shot(route + "-" + lang + width);
          if (width === 360) {
            await page.locator(".planning > header .primary").click();
            await dialog.waitFor();
            assert.ok(
              await dialog.evaluate(
                (el) =>
                  el.scrollWidth <= el.clientWidth + 1 &&
                  el.getBoundingClientRect().bottom <= innerHeight + 1,
              ),
            );
            await shot("form-" + route + lang);
            await page.keyboard.press("Escape");
            await dialog.waitFor({ state: "detached" });
          }
        }
        await page.setViewportSize({ width: 1440, height: 980 });
        await page.locator(".plan-chart").scrollIntoViewIfNeeded();
        await verifyPlot();
        await shot(route + "-comparison-" + lang);
        if (route === "budgets") {
          await page.locator(".plan-chart nav button").nth(1).click();
          await page.locator(".plan-chart .apexcharts-canvas").waitFor();
          await verifyPlot();
          await shot("utilization-" + lang);
          for (const status of ["near", "exceeded"]) {
            const card = page.locator('.plan-tile[data-status="' + status + '"]').first();
            if (await card.count()) {
              await card.scrollIntoViewIfNeeded();
              await shot(status + "-" + lang);
            }
          }
        }
        await page
          .locator(".plan-tools input[type=search]")
          .fill(route === "budgets" ? "Transport" : "Emergency");
        await page.waitForFunction(() => document.querySelectorAll(".plan-tile").length === 1);
        await tile.locator("a").click();
        await page.locator(".planning .record").first().waitFor();
        await page.evaluate(() => scrollTo(0, 0));
        await shot(route + "-detail-" + lang);
        await page.locator(".record").first().scrollIntoViewIfNeeded();
        await shot(route + "-records-" + lang);
        await page.locator(".plan-chart .apexcharts-canvas").waitFor();
        await page.locator(".plan-chart").scrollIntoViewIfNeeded();
        await verifyPlot();
        await shot(route + "-history-" + lang);
      }
    }
    await page.locator(".language-control select").selectOption("en");
    await page.waitForSelector("html[lang=en]");
    await go("budgets");
    await button("Create budget").click();
    await dialog.locator("[name=name]").fill("Weekend spending");
    await dialog.locator("[name=amount]").fill("900");
    await dialog.locator("[name=period]").selectOption("custom");
    await dialog.locator("[name=end]").fill(today);
    await shot("create-budget");
    await save();
    await page.waitForURL("**/budgets/*");
    await page.getByRole("heading", { name: "Weekend spending", exact: true }).waitFor();
    await tile.locator("summary").click();
    await button("Edit").click();
    await dialog.locator("[name=amount]").fill("1200");
    await shot("edit-budget");
    await dialog.locator("input[required][type=checkbox]").check();
    await save();
    await page.reload();
    await tile.getByText(/1,200/).first().waitFor();
    await go("goals");
    await button("Create goal").click();
    await dialog.locator("[name=name]").fill("Art course");
    await dialog.locator("[name=target]").fill("500");
    await dialog.locator("[name=initial]").fill("100");
    await shot("create-goal");
    await save();
    await page.waitForURL("**/goals/*");
    await page.getByRole("heading", { name: "Art course", exact: true }).waitFor();
    await button("Add contribution").click();
    await dialog.locator("[name=amount]").fill("400");
    await shot("contribution");
    await save();
    await tile.getByText("Completed", { exact: true }).waitFor();
    await shot("achievement");
    await tile.locator("summary").click();
    await button("Record withdrawal").click();
    await dialog.locator("[name=amount]").fill("50");
    await dialog.locator("input[required][type=checkbox]").check();
    await shot("withdrawal");
    await save();
    await page.reload();
    await tile.getByText("Active", { exact: true }).waitFor();
    await go("notifications");
    await page.locator(".notification-center select").first().selectOption("goals");
    await page
      .locator(".notification-item")
      .getByText("Goal achieved", { exact: true })
      .first()
      .waitFor();
    await shot("goal-alert");
    await page.locator(".notification-center select").first().selectOption("budgets");
    await page.locator(".notification-item").getByText("Budget created", { exact: true }).waitFor();
    await shot("budget-alert");
    await go("profile");
    await page.locator("#preferences input").first().waitFor();
    await page.locator("#preferences").scrollIntoViewIfNeeded();
    await shot("preferences");
    await page.goto(base);
    await page
      .locator(".plan-snapshot")
      .getByText(/Monthly spending/)
      .waitFor();
    await page.locator(".finance .apexcharts-canvas").first().waitFor();
    await shot("dashboard");
    assert.deepEqual(errors, []);
  },
);
