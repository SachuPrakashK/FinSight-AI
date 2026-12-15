import { accountDetail } from "./account.service.js";
import { Router } from "express";
import { asyncRoute } from "../auth/http.js";
import { currentUser, requireAuth } from "../auth/session.service.js";
import { addAccount, editAccount, listAccounts } from "./account.service.js";

export const accounts = Router();
accounts.use(requireAuth);
accounts.get(
  "/",
  asyncRoute(async (_request, response) => {
    response.json({ data: { accounts: await listAccounts(currentUser(response).id) } });
  }),
);
accounts.post(
  "/",
  asyncRoute(async (request, response) => {
    const account = await addAccount(
      currentUser(response).id,
      request.body,
      request.get("Idempotency-Key"),
    );
    response.status(201).json({ data: { account } });
  }),
);
accounts.patch(
  "/:id",
  asyncRoute(async (request, response) => {
    const account = await editAccount(
      currentUser(response).id,
      String(request.params.id),
      request.body,
    );
    response.json({ data: { account } });
  }),
);
accounts.get(
  "/:id",
  asyncRoute(async (req, res) => {
    res.json({
      data: { account: await accountDetail(currentUser(res).id, String(req.params.id)) },
    });
  }),
);
