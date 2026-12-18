import { prisma } from "../db.js";
import { lockUser } from "../auth/session.service.js";
import { reminders } from "./alerts.js";

async function run() {
  let after = "";
  for (;;) {
    const users = await prisma.user.findMany({
      where: {
        id: { gt: after },
        deletedAt: null,
        deactivatedAt: null,
        OR: [
          { budgets: { some: { notify: true, archivedAt: null } } },
          { goals: { some: { notify: true, archivedAt: null } } },
        ],
      },
      orderBy: { id: "asc" },
      select: { id: true },
      take: 50,
    });
    if (!users.length) return;
    for (const { id } of users) {
      await prisma.$transaction(
        async (tx) => {
          await lockUser(tx, id);
          await reminders(tx, id);
        },
        { timeout: 30000 },
      );
      after = id;
    }
  }
}
await run().finally(() => prisma.$disconnect());
