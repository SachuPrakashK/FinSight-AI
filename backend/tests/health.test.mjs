import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { app } from "../dist/app.js";
import { prisma } from "../dist/db.js";
import { Prisma } from "@prisma/client";

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("health endpoint returns the service status contract", async () => {
  const response = await fetch(`${baseUrl}/api/v1/health`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "finsight-api",
  });
});

test("registration reports unavailable database without exposing configuration", async (t) => {
  const original = prisma.user.findUnique;
  t.after(() => {
    prisma.user.findUnique = original;
  });
  prisma.user.findUnique = async () => {
    throw new Prisma.PrismaClientInitializationError(
      "Environment variable not found: DATABASE_URL.",
      Prisma.prismaVersion.client,
    );
  };
  const password = "temporary-test-input";
  const response = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test User",
      email: "test@example.test",
      password,
      confirmPassword: password,
      termsAccepted: true,
    }),
  });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
  assert.doesNotMatch(JSON.stringify(body), /DATABASE_URL/);
});

test("unknown API paths return a consistent not found error", async () => {
  const response = await fetch(`${baseUrl}/api/v1/not-a-route`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: {
      code: "NOT_FOUND",
      message: "The requested resource was not found.",
    },
  });
});
