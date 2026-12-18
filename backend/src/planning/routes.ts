import { Router } from "express";
import { z } from "zod";
import type { PlanKind, PlanPage } from "@finsight/shared";
import { prisma } from "../db.js";
import { asyncRoute } from "../auth/http.js";
import { currentUser, requireAuth } from "../auth/session.service.js";
import { mutate } from "../ledger/ledger.js";
import { calendar, cards, entries, summarize } from "./data.js";
import { currency, date, key, missing, writeBudget, writeGoal } from "./mutations.js";
import { month } from "./calculations.js";

const query = z
  .object({
    currency: currency.optional(),
    accountId: key.optional(),
    date: date.optional(),
    q: z.string().max(100).optional(),
    status: z.string().max(30).optional(),
    sort: z.enum(["priority", "deadline"]).default("deadline"),
    page: z.coerce.number().int().min(1).max(10000).default(1),
  })
  .strict();
export function planning(kind: PlanKind) {
  const router = Router();
  router.use(requireAuth);
  const read = (mode: "list" | "summary" | "detail" | "entries") =>
    asyncRoute(async (req, res) => {
      const user = currentUser(res),
        userId = user.id;
      const f = query.parse(req.query);
      const id = mode === "detail" || mode === "entries" ? key.parse(req.params.id) : undefined;
      const data = await prisma.$transaction(
        async (tx) => {
          const { today, zone } = await calendar(tx, userId);
          const report = f.date ?? today;
          const code = f.currency ?? currency.catch("INR").parse(user.preferredCurrency);
          const all = await cards(
            tx,
            userId,
            kind,
            today,
            zone,
            report,
            id
              ? { id }
              : {
                  accountId: f.accountId,
                  ...(mode === "summary" ? { currency: code, archivedAt: null } : {}),
                },
          );
          if (id) {
            const c = all[0] ?? missing();
            if (mode === "entries") return entries(tx, userId, kind, c, zone, f.page);
            return c;
          }
          const historical = !!f.date && kind === "budgets";
          const selected = all.filter(
            (c) =>
              c.currency === code &&
              (!historical || (c.start < month(report, 1) && c.end! >= month(report))),
          );
          const visible = selected.filter(
            (c) =>
              (!f.q || c.name.toLowerCase().includes(f.q.toLowerCase())) &&
              (f.status
                ? c.status === f.status || (!c.archived && c.indicator === f.status)
                : !c.archived),
          );
          const order = ["HIGH", "NORMAL", "LOW"];
          visible.sort(
            (a, b) =>
              (f.sort === "priority" ? order.indexOf(a.priority) - order.indexOf(b.priority) : 0) ||
              (a.end ?? "z").localeCompare(b.end ?? "z") ||
              a.name.localeCompare(b.name),
          );
          return {
            today,
            currency: code,
            currencies: [...new Set([code, ...all.map((c) => c.currency)])],
            items: mode === "summary" ? [] : visible.slice((f.page - 1) * 12, f.page * 12),
            total: visible.length,
            summary: summarize(selected, kind, historical),
          } satisfies PlanPage;
        },
        { isolationLevel: "RepeatableRead" },
      );
      res.json({ data });
    });
  router.get("/", read("list"));
  router.get("/summary", read("summary"));
  router.get("/:id", read("detail"));
  router.get(kind === "goals" ? "/:id/contributions" : "/:id/transactions", read("entries"));
  const write = (action: string) =>
    asyncRoute(async (req, res) => {
      const userId = currentUser(res).id,
        id = action === "create" ? undefined : key.parse(req.params.id);
      const token = z.string().min(1).max(128).parse(req.get("Idempotency-Key"));
      const result = await mutate(
        userId,
        token,
        [req.path, req.body],
        kind + "." + action,
        async (tx) => {
          const ctx = { tx, userId, id, action, body: req.body, ...(await calendar(tx, userId)) };
          return kind === "budgets"
            ? writeBudget(ctx)
            : writeGoal(ctx, req.params.entry ? key.parse(req.params.entry) : undefined);
        },
      );
      res.status(req.method === "POST" ? 201 : 200).json({ data: result });
    });
  router.post("/", write("create"));
  router.patch("/:id", write("edit"));
  for (const action of [
    "archive",
    "restore",
    ...(kind === "goals" ? ["pause", "resume", "contributions"] : ["duplicate"]),
  ])
    router.post("/:id/" + action, write(action));
  if (kind === "goals") router.patch("/:id/contributions/:entry", write("contributions"));
  return router;
}
