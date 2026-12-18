import { mutate } from "../ledger/ledger.js";
import { recordNotification } from "../notifications/service.js";
import { prisma } from "../db.js";
import { AuthError } from "../auth/http.js";
import { lockUser } from "../auth/session.service.js";
import { createAccount, updateAccount } from "./account.validation.js";

export async function listAccounts(userId: string) {
  return prisma.account.findMany({
    where: { userId },
    orderBy: [{ isActive: "desc" }, { name: "asc" }, { id: "asc" }],
  });
}

export async function addAccount(userId: string, input: unknown, key?: string) {
  const data = createAccount.parse(input);
  return mutate(userId, key, data, "account.create", async (transaction) => {
    const account = await transaction.account.create({
      data: { ...data, userId, currentBalance: data.openingBalance },
    });

    await recordNotification(transaction, userId, "accountCreated", account.id, {
      accountName: account.name,
    });
    return account;
  });
}

export async function editAccount(userId: string, id: string, input: unknown) {
  const data = updateAccount.parse(input);
  return prisma.$transaction(async (transaction) => {
    await lockUser(transaction, userId);
    const account = await transaction.account.findFirst({ where: { id, userId } });
    if (!account) throw new AuthError("ACCOUNT_NOT_FOUND", 404);
    if (data.currency && data.currency !== account.currency) {
      const history = await transaction.transaction.count({
        where: { OR: [{ accountId: id }, { destinationId: id }] },
      });
      if (
        history ||
        (await transaction.budget.count({ where: { accountId: id } })) ||
        (await transaction.savingsGoal.count({ where: { accountId: id } })) ||
        !account.openingBalance.isZero() ||
        !account.currentBalance.isZero()
      ) {
        throw new AuthError("ACCOUNT_CURRENCY_LOCKED", 409);
      }
    }
    const updated = await transaction.account.update({ where: { id }, data });
    await transaction.auditLog.create({
      data: { userId, action: "account.update", entityType: "Account", entityId: id },
    });
    return updated;
  });
}
export async function accountDetail(userId: string, id: string) {
  const account = await prisma.account.findFirst({ where: { userId, id } });
  if (!account) throw new AuthError("ACCOUNT_NOT_FOUND", 404);
  return account;
}
