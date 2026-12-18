import { randomUUID } from "node:crypto";
import { authenticator } from "otplib";
import assert from "node:assert/strict";
import { test, before, after, beforeEach, afterEach } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium, firefox, webkit } from "playwright-core";
import { readFile } from "node:fs/promises";

if (!process.env.CHROME_PATH) {
  test.skip("Set CHROME_PATH to run browser tests", () => {});
} else {
  let api, server, browser, page, base, user, requests;
  const profile = {
    id: "example",
    email: "user@example.test",
    name: "Test User",
    preferredLanguage: "hi",
    hasPassword: true,
    twoFactorEnabled: false,
  };
  before(async () => {
    server = await createServer({
      plugins: [
        {
          name: "test-api",
          configureServer(vite) {
            vite.middlewares.use((req, res, next) => {
              if (api && req.url.startsWith("/api/")) return api(req, res);
              next();
            });
          },
        },
      ],
      root: fileURLToPath(new URL("../", import.meta.url)),
      server: { host: "127.0.0.1", port: 0 },
      logLevel: "error",
    });
    await server.listen();
    base = server.resolvedUrls.local[0];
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
  });
  after(async () => {
    await browser?.close();
    await server?.close();
  });
  beforeEach(async () => {
    user = null;
    requests = [];
    page = await browser.newPage({ locale: "en-US" });
    page.setDefaultTimeout(30000);
    await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
    await page.route("**/api/v1/**", async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.split("/").pop();
      const body = req.postDataJSON();
      requests.push({ path, body });
      const fail = (code) =>
        route.fulfill({ status: 401, json: { error: { code, message: "Raw server text" } } });
      if (path === "me" && !user) return fail("UNAUTHORIZED");
      if (path === "login") return fail("INVALID_CREDENTIALS");
      if (path === "verify") user = { ...profile };
      if (path === "preferences") user.preferredLanguage = body.language;
      if (path === "logout") user = null;
      await route.fulfill({ json: { data: { user } } });
    });
  });
  afterEach(async () => page.close());
  async function visit(path) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.locator(".auth-card").waitFor();
  }
  const fill = (name, value) => page.locator("[name=" + name + "]").fill(value);
  const submit = () => page.locator(".auth-submit").first().click();
  test("protected route redirects, login validates and password toggles", async () => {
    await visit("account");
    assert.match(page.url(), /login$/);
    await submit();
    assert.match(await page.getByRole("alert").innerText(), /valid email/);
    await page.locator(".password-toggle").click();
    assert.equal(await page.locator("[name=password]").getAttribute("type"), "text");
    await fill("email", profile.email);
    await fill("password", "example password");
    await submit();
    await page.getByText("Incorrect email or password.").waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(), /Raw server text/);
  });
  test("registration rejects mismatched confirmation before submission", async () => {
    await visit("register");
    await fill("name", "First Last");
    await fill("email", profile.email);
    await fill("password", "example password");
    await fill("confirmPassword", "different password");
    await page.locator("[type=checkbox]").check();
    await submit();
    assert.match(await page.getByRole("alert").innerText(), /do not match/);
    assert.ok(!requests.some((r) => r.path === "register"));
  });
  test("session restores database language, saves a change and logs out", async () => {
    user = { ...profile };
    await visit("account");
    await page.waitForSelector("html[lang=hi]");
    await page.locator("select").selectOption("en");
    await page.waitForSelector("html[lang=en]");
    assert.equal(user.preferredLanguage, "en");
    await page.reload();
    await page.locator(".auth-submit").nth(1).click();
    await page.waitForURL("**/login");
    assert.equal(user, null);
  });
  test("password request and reset submit the emailed token", async () => {
    await visit("forgot-password");
    await fill("email", profile.email);
    await submit();
    await page.getByRole("status").waitFor();
    assert.equal(requests.at(-1).body.email, profile.email);
    await visit("reset-password?token=sample");
    for (const key of ["password", "confirmPassword"]) await fill(key, "new example password");
    await submit();
    await page.getByRole("status").waitFor();
    assert.equal(requests.at(-1).body.token, "sample");
  });
  for (const code of ["123456", "ABCDEF1234"]) {
    test("MFA submission with " + code.length + " characters", async () => {
      await visit("two-factor");
      if (code.length === 10) await page.locator(".auth-secondary").click();
      assert.equal(
        await page.locator("[name=code]").getAttribute("inputmode"),
        code.length === 10 ? "text" : "numeric",
      );
      await fill("code", code);
      await submit();
      await page.waitForURL(base);
      assert.equal(requests.find((r) => r.path === "verify").body.code, code);
    });
  }
  test("English fallback and local preference survive reload", async () => {
    await page.addInitScript(() => {
      if (!localStorage.getItem("finsight-language"))
        localStorage.setItem("finsight-language", "fr");
    });
    await visit("login");
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    assert.deepEqual(
      await page.locator("select option").evaluateAll((options) => options.map((o) => o.value)),
      ["en", "hi"],
    );
    await page.locator("select").selectOption("hi");
    await page.reload();
    await page.waitForSelector("html[lang=hi]");
  });
  test(
    "real session, preference, enrollment and recovery login",
    { skip: !process.env.TEST_DATABASE_URL },
    async () => {
      const url = new URL(process.env.TEST_DATABASE_URL);
      assert.ok(
        ["127.0.0.1", "localhost"].includes(url.hostname) &&
          url.pathname === "/finsight_test" &&
          !url.search,
      );
      Object.assign(process.env, {
        NODE_ENV: "test",
        DATABASE_URL: url.href,
        FRONTEND_ORIGIN: new URL(base).origin,
        EMAIL_HOST: "",
        SESSION_SECRET: randomUUID(),
        TWO_FACTOR_ENCRYPTION_KEY: randomUUID().replaceAll("-", "").repeat(2),
      });
      const { prisma } = await import("../../backend/dist/db.js");
      api = (await import("../../backend/dist/app.js")).app;
      await page.unroute("**/api/v1/**");
      const email = randomUUID() + "@example.test";
      const password = randomUUID();
      async function login() {
        await fill("email", email);
        await fill("password", password);
        await submit();
      }
      try {
        await visit("register");
        await fill("name", "Test User");
        await fill("email", email);
        await fill("password", password);
        await fill("confirmPassword", password);
        await page.locator("[type=checkbox]").check();
        await submit();
        await page.getByRole("status").waitFor();
        await visit("login");
        await login();
        await page.waitForURL(base);
        await visit("account");
        await page.locator("select").selectOption("hi");
        await page.waitForSelector("html[lang=hi]");
        assert.equal(
          (await prisma.user.findUniqueOrThrow({ where: { email } })).preferredLanguage,
          "hi",
        );
        await fill("password", password);
        const setup = page.waitForResponse((res) => res.url().endsWith("/2fa/setup"));
        await submit();
        const { data } = await (await setup).json();
        const secret = new URL(data.provisioningUri).searchParams.get("secret");
        // Keep the test authenticator and in-process API on the same TOTP step.
        authenticator.options = { epoch: Date.UTC(2026, 11, 15, 12) };
        await fill("code", authenticator.generate(secret));
        await submit();
        const recovery = (await page.locator("code").innerText()).slice(0, 10);
        await page.locator(".auth-submit").nth(1).click();
        await page.waitForURL("**/login");
        await page.locator("select").selectOption("en");
        await login();
        await page.waitForURL("**/two-factor");
        await page.locator(".auth-secondary").click();
        await fill("code", recovery);
        await submit();
        await page.waitForURL(base);
        await page.waitForSelector("html[lang=hi]");
        await visit("account");
        await page.locator("[name=code]").waitFor();
      } finally {
        api = undefined;
        await prisma.user.deleteMany({ where: { email } });
        await prisma.$disconnect();
      }
    },
  );
  for (const lang of ["en", "hi"]) {
    test(lang + " authentication pages fit mobile, tablet and desktop", async () => {
      const locale = JSON.parse(
        await readFile(new URL("../src/i18n/locales/" + lang + ".json", import.meta.url), "utf8"),
      );
      await visit("login");
      await page.locator("select").selectOption(lang);
      for (const [path, key] of Object.entries({
        login: "login",
        register: "register",
        "forgot-password": "forgot",
        "reset-password": "reset",
        "verify-email": "verify",
        "two-factor": "mfa",
        account: "profile",
      })) {
        if (path === "account") user = { ...profile, preferredLanguage: lang };
        await visit(path);
        await page.waitForSelector("html[lang=" + lang + "]");
        assert.equal(await page.locator("h1").innerText(), locale.auth[key + "Title"]);
        for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 850 });
          const fits = await page.evaluate(() =>
            [
              document.documentElement,
              ...document.querySelectorAll(".auth-card,form,button,h1"),
            ].every((el) => el.scrollWidth <= el.clientWidth + 1),
          );
          assert.ok(fits, path + " " + width);
          if (process.env.QA_SCREENSHOTS && [360, 1440].includes(width))
            await page.screenshot({
              path: "qa/4.1.1/" + path + "-" + lang + width + ".png",
              fullPage: true,
            });
        }
      }
    });
  }
}
