import { planning } from "./planning/routes.js";
import { ledger } from "./ledger/routes.js";
import { dashboard } from "./dashboard/dashboard.routes.js";
import { accounts } from "./accounts/account.routes.js";
import { Prisma } from "@prisma/client";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { ZodError } from "zod";
import type { ApiError, HealthResponse } from "@finsight/shared";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { auth } from "./auth/auth.routes.js";
import { users } from "./users/user.routes.js";
import { avatar } from "./users/avatar.routes.js";
import { notifications } from "./notifications/routes.js";
import { asyncRoute, AuthError } from "./auth/http.js";
const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: config.FRONTEND_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
if (config.NODE_ENV === "production") app.set("trust proxy", 1);

app.use("/api/v1", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    (!req.is("application/json") ||
      (req.headers.origin && req.headers.origin !== config.FRONTEND_ORIGIN))
  )
    return next(new AuthError("CSRF_INVALID", 403));
  next();
});
app.use("/api/v1/auth", auth);
app.use("/api/v1/users", users);
app.use("/api/v1/users/avatar", avatar);
app.use("/api/v1/notifications", notifications);
app.use("/api/v1/ledger", ledger);
app.use("/api/v1/budgets", planning("budgets"));
app.use("/api/v1/goals", planning("goals"));
app.use("/api/v1/accounts", accounts);
app.use("/api/v1/dashboard", dashboard);
app.get("/api/v1/health", (_request, response) => {
  const health: HealthResponse = { status: "ok", service: "finsight-api" };
  response.status(200).json(health);
});
app.get(
  "/api/v1/health/database",
  asyncRoute(async (_request, response) => {
    await prisma.$queryRaw`SELECT 1`;
    return response.json({ data: { status: "ok", database: "connected" } });
  }),
);

app.use((_request, response) => {
  const error: ApiError = {
    error: { code: "NOT_FOUND", message: "The requested resource was not found." },
  };
  response.status(404).json(error);
});

const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (
    error instanceof Error &&
    "code" in error &&
    error.code === "P2002" &&
    _request.path === "/api/v1/auth/register"
  ) {
    response.status(409).json({ error: { code: "EMAIL_IN_USE" } });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    response.status(409).json({ error: { code: "CONFLICT" } });
    return;
  }
  if (error instanceof Error && "status" in error && error.status === 413) {
    response.status(413).json({ error: { code: "INVALID_FILE" } });
    return;
  }
  if (error instanceof AuthError) {
    response.status(error.status).json({ error: { code: error.message } });
    return;
  }
  if (error instanceof ZodError || error instanceof SyntaxError) {
    const body: ApiError = {
      error: { code: "VALIDATION_ERROR", message: "The request did not pass validation." },
    };
    response.status(400).json(body);
    return;
  }

  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError
  ) {
    response.status(503).json({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "The database is unavailable. Please try again shortly.",
      },
    });
    return;
  }

  const body: ApiError = {
    error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." },
  };
  response.status(500).json(body);
};

app.use(errorHandler);

export { app };
