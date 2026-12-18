import assert from "node:assert/strict";
import { test, after, beforeEach, mock } from "node:test";
import { randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import { authenticator } from "otplib";
import { OAuth2Client } from "google-auth-library";
import nodemailer from "nodemailer";

const database = process.env.TEST_DATABASE_URL;
if (!database) {
  test.skip("PostgreSQL authentication suite requires TEST_DATABASE_URL", () => {});
} else {
  const url = new URL(database);
  assert.ok(
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
      url.pathname === "/finsight_test" &&
      !url.search,
  );
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_URL: database,
    SESSION_SECRET: randomUUID(),
    TWO_FACTOR_ENCRYPTION_KEY: randomUUID().replaceAll("-", "").repeat(2),
    GOOGLE_CLIENT_ID: "test",
    GOOGLE_CLIENT_SECRET: "test",
    GOOGLE_CALLBACK_URL: "http://localhost/api/v1/auth/google/callback",
    EMAIL_HOST: "mock",
    EMAIL_USER: "test",
    EMAIL_PASSWORD: "test",
    EMAIL_FROM: "test@example.test",
  });
  const mail = [];
  mock.method(nodemailer, "createTransport", () => ({ sendMail: async (msg) => mail.push(msg) }));
  const { app } = await import("../dist/app.js");
  const { prisma } = await import("../dist/db.js");
  const { authLimiter } = await import("../dist/auth/http.js");
  const { hashToken, hashRecovery, verifyPassword } = await import("../dist/security.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1";
  const suffix = randomUUID() + "@example.test";
  const password = randomUUID();
  const credentials = { email: "owner" + suffix, password };
  const registration = {
    ...credentials,
    confirmPassword: password,
    name: "Test Owner",
    termsAccepted: true,
    language: "hi",
  };
  const owner = () => prisma.user.findUniqueOrThrow({ where: { email: credentials.email } });
  beforeEach(() => authLimiter.resetKey("127.0.0.1"));
  after(async () => {
    server.close();
    await prisma.user.deleteMany({ where: { email: { endsWith: suffix } } });
    await prisma.$disconnect();
  });
  function client(initial = {}) {
    const cookies = { ...initial };
    async function call(path, body, status = 200, csrf = true) {
      const headers = {
        "content-type": "application/json",
        cookie: Object.entries(cookies)
          .map(([k, v]) => k + "=" + v)
          .join("; "),
      };
      if (csrf && cookies.finsight_csrf) headers["x-csrf-token"] = cookies.finsight_csrf;
      const method = body === undefined ? "GET" : path.startsWith("/users") ? "PATCH" : "POST";
      const res = await fetch(base + (path.startsWith("/users") ? "" : "/auth") + path, {
        method,
        body: JSON.stringify(body),
        headers,
        redirect: "manual",
      });
      const result = await res.json().catch(() => ({}));
      if (status)
        assert.equal(res.status, status, path + " " + res.status + " " + result.error?.code);
      for (const cookie of res.headers.getSetCookie()) {
        const [key, value] = cookie.split(";")[0].split("=");
        cookies[key] = value;
      }
      return {
        data: result.data,
        status: res.status,
        location: res.headers.get("location"),
        headers: res.headers,
      };
    }
    return { cookies, call };
  }
  const browser = client();
  const { call } = browser;
  const lastToken = () => new URL(mail.at(-1).text.split(" ").at(-1)).searchParams.get("token");
  test("invalid registration and mismatched confirmation", async () => {
    await call("/register", {}, 400);
    await call("/register", { ...registration, confirmPassword: "wrong" }, 400);
  });
  test("registration hashes password and sends localized verification", async () => {
    const { data } = await call("/register", registration, 201);
    assert.equal(data.user.passwordHash, undefined);
    const user = await owner();
    assert.match(user.passwordHash, /^\$argon2id/);
    assert.ok(await verifyPassword(user.passwordHash, password));
    assert.match(mail.at(-1).subject, /ईमेल सत्यापित करें/);
  });
  test("duplicate registration is case insensitive", async () => {
    await call("/register", { ...registration, email: credentials.email.toUpperCase() }, 409);
  });
  test("expired and reused verification links fail", async () => {
    const token = lastToken();
    await prisma.emailVerificationToken.update({
      where: { tokenHash: hashToken(token) },
      data: { expiresAt: new Date(0) },
    });
    await call("/verify-email", { token }, 400);
    await call("/resend-verification", credentials);
    const fresh = { token: lastToken() };
    await call("/verify-email", fresh);
    await call("/verify-email", fresh, 400);
    assert.ok((await owner()).emailVerifiedAt);
  });
  test("bad password rejected and rate limit enforced", async () => {
    await call("/login", { ...credentials, password: randomUUID() }, 401);
    for (let n = 1; n < 12; n++) await call("/login", {}, 400);
    await call("/login", {}, 429);
  });
  test("login restores session and protects writes with CSRF", async () => {
    const result = await call("/login", credentials);
    assert.match(
      result.headers.getSetCookie().find((c) => c.startsWith("finsight_session=")),
      /HttpOnly.*SameSite=Lax/,
    );
    assert.equal((await call("/me")).data.user.email, credentials.email);
    await call("/logout", {}, 403, false);
    await call("/users/preferences", { language: "hi" }, 403, false);
  });
  test("preferences persist and cannot target another user", async () => {
    const other = client();
    const email = "other" + suffix;
    await call("/users/preferences", { language: "fr" }, 400);
    const { data } = await other.call("/register", { ...registration, email }, 201);
    await other.call("/login", { email, password });
    await call("/users/preferences", { userId: data.user.id, language: "en" });
    assert.equal((await owner()).preferredLanguage, "en");
    assert.equal((await other.call("/users/preferences")).data.language, "hi");
  });
  test("expired sessions cannot be restored", async () => {
    await prisma.session.update({
      where: { tokenHash: hashToken(browser.cookies.finsight_session) },
      data: { expiresAt: new Date(0) },
    });
    await call("/me", undefined, 401);
  });
  test("logout revokes copied cookies and logout-all revokes other devices", async () => {
    await call("/login", credentials);
    const copied = client(browser.cookies);
    await call("/logout", {});
    await copied.call("/me", undefined, 401);
    const other = client();
    await other.call("/login", credentials);
    await call("/login", credentials);
    await call("/logout-all", {});
    await other.call("/me", undefined, 401);
    await call("/me", undefined, 401);
  });
  let secret, codes;
  // Avoid a 30-second clock rollover during the real Argon2 check.
  authenticator.options = { epoch: Date.UTC(2026, 11, 15, 12) };
  const otp = () => authenticator.generate(secret);
  test("setup requires password and enrollment is session-bound", async () => {
    await call("/login", credentials);
    await call("/2fa/setup", { password: "wrong" }, 401);
    const result = await call("/2fa/setup", { password });
    secret = new URL(result.data.provisioningUri).searchParams.get("secret");
    assert.equal((await owner()).twoFactorEnabled, false);
    const other = client();
    await other.call("/login", credentials);
    await other.call("/2fa/enroll", { code: otp() }, 400);
    await call("/2fa/enroll", { code: otp() === "123456" ? "234567" : "123456" }, 401);
    assert.equal((await owner()).twoFactorEnabled, false);
  });
  test("expired setup must be restarted", async () => {
    await prisma.user.update({
      where: { email: credentials.email },
      data: { pendingUntil: new Date(0) },
    });
    await call("/2fa/enroll", { code: otp() }, 400);
    const result = await call("/2fa/setup", { password });
    secret = new URL(result.data.provisioningUri).searchParams.get("secret");
  });
  test("pending enrollment activates once and stores hashed recovery codes", async () => {
    codes = (await call("/2fa/enroll", { code: otp() })).data.recoveryCodes;
    assert.equal(codes.length, 10);
    assert.equal((await owner()).pendingSecret, null);
    const row = await prisma.twoFactorRecoveryCode.findFirst({
      where: { userId: (await owner()).id, codeHash: hashRecovery(codes[0]) },
    });
    assert.ok(row);
    await call("/2fa/enroll", { code: otp() }, 400);
    await call("/2fa/setup", { password }, 409);
  });
  test("login requires MFA and concurrent challenge replay creates one session", async () => {
    await call("/logout", {});
    assert.equal((await call("/login", credentials)).data.requiresTwoFactor, true);
    await call("/me", undefined, 401);
    const replay = client(browser.cookies);
    const results = await Promise.all(
      [browser, replay].map((c) => c.call("/2fa/verify", { code: otp() }, 0)),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
  });
  test("expired login challenge does not consume recovery code", async () => {
    const c = client();
    await c.call("/login", credentials);
    await prisma.mfaLoginChallenge.update({
      where: { tokenHash: hashToken(c.cookies.finsight_mfa) },
      data: { expiresAt: new Date(0) },
    });
    await c.call("/2fa/verify", { code: codes[0] }, 401);
  });
  test("recovery code cannot be reused across challenges", async () => {
    const clients = [client(), client()];
    for (const c of clients) await c.call("/login", credentials);
    const results = await Promise.all(
      clients.map((c) => c.call("/2fa/verify", { code: codes[0] }, 0)),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
    const loser = clients[results.findIndex((r) => r.status === 401)];
    await loser.call("/2fa/verify", { code: codes[1] });
    await loser.call("/me");
  });
  const claims = { sub: randomUUID(), email: "google" + suffix, email_verified: true };
  let verifier;
  mock.method(OAuth2Client.prototype, "getToken", async (opts) => {
    verifier = opts.codeVerifier;
    return { tokens: { id_token: "mock" } };
  });
  mock.method(OAuth2Client.prototype, "verifyIdToken", async () => ({ getPayload: () => claims }));
  async function google(c, valid = true) {
    const start = await c.call("/google", undefined, 302);
    const params = new URL(start.location).searchParams;
    const state = valid ? params.get("state") : "wrong";
    const result = await c.call("/google/callback?code=test&state=" + state, undefined, 302);
    if (valid)
      assert.equal(
        createHash("sha256").update(verifier).digest("base64url"),
        params.get("code_challenge"),
      );
    return result.location;
  }
  test("OAuth state mismatch rejects before code exchange", async () => {
    assert.match(await google(client(), false), /error=google/);
    assert.equal(verifier, undefined);
  });
  test("OAuth creates account, refuses implicit linking and enforces MFA", async () => {
    const c = client();
    await google(c);
    assert.equal((await c.call("/me")).data.user.email, claims.email);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: claims.email } });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorSecretEncrypted: (await owner()).twoFactorSecretEncrypted,
      },
    });
    const fresh = client();
    assert.match(await google(fresh), /two-factor$/);
    await fresh.call("/me", undefined, 401);
    await fresh.call("/2fa/verify", { code: otp() });
    claims.sub = randomUUID();
    claims.email = credentials.email;
    assert.match(await google(client()), /google_account_link/);
  });
  test("disable requires password and OTP, removes recovery material", async () => {
    await call("/login", credentials);
    await call("/2fa/verify", { code: otp() });
    await call("/2fa/disable", { password: "bad", code: otp() }, 401);
    await call("/2fa/disable", { password, code: otp() });
    assert.equal((await owner()).twoFactorSecretEncrypted, null);
    assert.equal(
      await prisma.twoFactorRecoveryCode.count({ where: { userId: (await owner()).id } }),
      0,
    );
  });
  test("deleted and deactivated users lose access", async () => {
    for (const key of ["deletedAt", "deactivatedAt"]) {
      const where = { email: credentials.email };
      await prisma.user.update({ where, data: { [key]: new Date() } });
      await call("/login", credentials, 401);
      await call("/me", undefined, 401);
      await prisma.user.update({ where, data: { [key]: null } });
    }
  });
  test("recovery rejects expired and reused tokens and revokes sessions", async () => {
    await call("/forgot-password", credentials);
    assert.match(mail.at(-1).subject, /Reset your password/);
    const token = lastToken();
    await prisma.passwordResetToken.update({
      where: { tokenHash: hashToken(token) },
      data: { expiresAt: new Date(0) },
    });
    const next = randomUUID();
    const body = { token, password: next, confirmPassword: next };
    await call("/reset-password", body, 400);
    await call("/forgot-password", credentials);
    body.token = lastToken();
    await call("/reset-password", body);
    await call("/reset-password", body, 400);
    await call("/me", undefined, 401);
    await call("/login", credentials, 401);
    await call("/login", { ...credentials, password: next });
  });
}
