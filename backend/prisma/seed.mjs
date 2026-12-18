import { createHash } from "node:crypto";
import { seedPlanning } from "./planning.mjs";
import { buildDemo } from "./demo.mjs";
import "dotenv/config";
import { createRequire } from "node:module";
import argon2 from "argon2";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const email = (process.env.DEMO_EMAIL || "demo@example.test").toLowerCase();
const password = process.env.SEED_DEMO_PASSWORD;
if (process.env.NODE_ENV === "production")
  throw new Error("The demo seed is disabled in production.");
if (!password || password.length < 12 || password.length > 128)
  throw new Error(
    "Set SEED_DEMO_PASSWORD to a unique password of at least 12 characters before seeding.",
  );

const id = "demo-" + createHash("sha256").update(email).digest("hex").slice(0, 24);
try {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && existing.id !== id)
    throw new Error("Email already belongs to a different user. Choose an unused DEMO_EMAIL.");
  if (existing) {
    console.info("Demo already initialized. Existing data preserved.");
  } else {
    const today =
      process.env.DEMO_DATE ||
      new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
    const demo = buildDemo(id, today);
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const languages = [
      ["en", "English", "English", true],
      ["hi", "Hindi", "हिन्दी", false],
    ];

    await prisma.$transaction(async (tx) => {
      for (const [code, name, nativeName, isDefault] of languages) {
        await tx.language.upsert({
          where: { code },
          create: { code, name, nativeName, isDefault },
          update: {},
        });
      }
      await tx.user.create({
        data: {
          id,
          email,
          name: "FinSight Demo",
          passwordHash,
          emailVerifiedAt: new Date(),
          preference: {
            create: {
              notificationPreferences: {
                accounts: true,
                profile: true,
                transactions: true,
                system: true,
              },
            },
          },
        },
      });
      await tx.account.createMany({ data: demo.accounts });
      await tx.category.createMany({ data: demo.categories });
      await tx.transaction.createMany({ data: demo.transactions });
    });
    console.info("Demo initialized through", today);
  }
  await prisma.$transaction(async (tx) => {
    if (await tx.transaction.findUnique({ where: { id: id + "-extra0" } })) return;
    const originals = await tx.transaction.findMany({
      where: {
        userId: id,
        type: "expense",
        deletedAt: null,
        accountId: id + "-a0",
        amount: { gte: 100 },
        currency: "INR",
        originalId: null,
        refunds: { none: {} },
      },
      orderBy: { transactionDate: "asc" },
      take: 5,
    });
    if (originals.length < 5) throw new Error("Demo expenses have been modified");
    const names = [
      "Travel",
      "Work",
      "Home",
      "Family",
      "Monthly",
      "Health",
      "Personal",
      "Food",
      "Online",
      "Local",
    ];
    const tags = names.map((name, index) => ({ id: id + "-tag" + index, userId: id, name }));
    await tx.tag.createMany({ data: tags });
    await tx.account.create({
      data: { userId: id, name: "Old wallet", accountType: "cash", isActive: false },
    });
    await tx.category.create({
      data: { userId: id, name: "Former rent", type: "expense", isActive: false },
    });
    const categories = await tx.category.findMany({ where: { userId: id, isDefault: true } });
    for (const c of categories)
      await tx.category.update({
        where: { id: c.id },
        data: { translationKey: c.translationKey ?? c.name },
      });
    // Equal transfers in opposite directions and matched refunds and splits leave each opening ledger intact.
    const rows = [];
    function append(index, fields) {
      rows.push({
        id: id + "-extra" + index,
        userId: id,
        accountId: id + "-a0",
        amount: "100",
        transactionDate: originals[index % 5].transactionDate,
        tags: [tags[index % 10].id],
        payment: index % 2 ? "upi" : "bank",
        ...fields,
      });
    }
    for (let i = 0; i < 8; i++)
      append(i, {
        type: "transfer",
        description: "Savings transfer",
        accountId: id + "-a" + (i % 2),
        destinationId: id + "-a" + (1 - (i % 2)),
      });
    originals.forEach((row, i) => {
      append(i + 8, {
        type: "refund",
        originalId: row.id,
        categoryId: row.categoryId,
        description: "Partial reimbursement",
      });
      append(i + 13, {
        type: "split",
        description: "Market basket",
        splits: [
          { categoryId: id + "-c5", amount: "60" },
          { categoryId: id + "-c6", amount: "40" },
        ],
      });
    });
    if ((await tx.transaction.count({ where: { userId: id } })) < 182) {
      for (let i = 18; i < 20; i++)
        append(i, {
          type: "transfer",
          description: "Wallet top-up",
          accountId: id + "-a" + (i % 2),
          destinationId: id + "-a" + (1 - (i % 2)),
        });
    }
    await tx.transaction.createMany({ data: rows });
  });
  const events = [
    ["registered", "security"],
    ["emailVerified", "security"],
    ["mfaEnabled", "security"],
    ["passwordReset", "security"],
    ["profileUpdated", "profile"],
    ["accountCreated", "accounts"],
    ["csvImported", "transactions"],
  ];
  const extraEvents = [
    ["mfaDisabled", "security"],
    ["photoUpdated", "profile"],
    ["photoRemoved", "profile"],
    ["preferencesUpdated", "profile"],
  ];
  const today = process.env.DEMO_DATE || new Date().toISOString().slice(0, 10);
  await prisma.notification.createMany({
    data: Array.from({ length: 28 + extraEvents.length }, (_, index) => {
      const [event, category] =
        index < 28 ? events[index % events.length] : extraEvents[index - 28];
      const createdAt = new Date(Date.parse(today) - (index < 28 ? index : index - 28) * 86400000);
      return {
        userId: id,
        event,
        category,
        priority:
          event === "mfaDisabled"
            ? "URGENT"
            : event === "passwordReset"
              ? "HIGH"
              : category === "profile" && event !== "photoRemoved"
                ? "LOW"
                : "NORMAL",
        metadata: event === "accountCreated" ? { accountName: "Personal Savings" } : {},
        action:
          event === "registered"
            ? null
            : category === "security"
              ? "/account"
              : category === "profile"
                ? "/profile"
                : "/" + category,
        eventKey: "demo:" + index,
        createdAt,
        readAt: index < 6 || index >= 28 ? null : createdAt,
        archivedAt: index === 14 ? createdAt : null,
      };
    }),
    skipDuplicates: true,
  });
  await seedPlanning(prisma, id, today);
} finally {
  await prisma.$disconnect();
}
