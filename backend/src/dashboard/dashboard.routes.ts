import { Router } from "express";
import { requireAuth, currentUser } from "../auth/session.service.js";
import { asyncRoute } from "../auth/http.js";
import { filters } from "./periods.js";
import { loadDashboard } from "./dashboard.service.js";

export const dashboard = Router();
dashboard.get(
  "/",
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = filters.parse(req.query);
    const user = currentUser(res);
    const data = await loadDashboard(user.id, user.preferredCurrency, input);
    res.json({ data });
  }),
);
