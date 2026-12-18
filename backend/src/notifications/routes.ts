import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { currentUser, requireAuth } from "../auth/session.service.js";
import { asyncRoute, AuthError } from "../auth/http.js";
import { prisma } from "../db.js";
import { preferences, metadataSchema, destinations } from "./service.js";

export const notifications = Router();
notifications.use(requireAuth);

const list = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    status: z.enum(["all", "read", "unread", "archived"]).default("all"),
    category: z
      .enum(["security", "transactions", "accounts", "profile", "system", "budgets", "goals"])
      .optional(),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    search: z.string().trim().min(1).max(150).optional(),
    planId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,100}$/)
      .optional(),
    events: z.string().max(600).optional(),
  })
  .strict();

notifications.get(
  "/",
  asyncRoute(async (req, res) => {
    const { page, status, category, priority, search, events, planId } = list.parse(req.query);
    const matches: Prisma.NotificationWhereInput[] = [];
    if (events !== undefined) matches.push({ event: { in: events.split(",") } });
    if (search)
      for (const field of ["accountName", "planName"])
        matches.push({
          metadata: {
            path: [field],
            string_contains: search.replace(/[\\%_]/g, (char) => "\\" + char),
            mode: "insensitive",
          },
        });
    const where: Prisma.NotificationWhereInput = {
      userId: currentUser(res).id,
      archivedAt: status === "archived" ? { not: null } : null,
      readAt: status === "read" ? { not: null } : status === "unread" ? null : undefined,
      category,
      priority,
      metadata: planId ? { path: ["planId"], equals: planId } : undefined,
      OR: matches.length ? matches : undefined,
    };
    const [items, total] = await prisma.$transaction([
      prisma.notification.findMany({
        where,
        skip: (page - 1) * 20,
        take: 20,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          event: true,
          category: true,
          priority: true,
          metadata: true,
          action: true,
          createdAt: true,
          readAt: true,
          archivedAt: true,
        },
      }),
      prisma.notification.count({ where }),
    ]);
    res.json({
      data: {
        items: items.map((item) => ({
          ...item,
          metadata: metadataSchema.catch({}).parse(item.metadata),
          action: destinations.nullable().catch(null).parse(item.action),
        })),
        total,
      },
    });
  }),
);

notifications.get(
  "/unread-count",
  asyncRoute(async (_req, res) => {
    const count = await prisma.notification.count({
      where: { userId: currentUser(res).id, archivedAt: null, readAt: null },
    });
    res.json({ data: { count } });
  }),
);

notifications.post(
  "/read-all",
  asyncRoute(async (_req, res) => {
    const result = await prisma.notification.updateMany({
      where: { userId: currentUser(res).id, archivedAt: null, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ data: result });
  }),
);

notifications.get(
  "/preferences",
  asyncRoute(async (_req, res) => {
    const stored = await prisma.userPreference.findUnique({
      where: { userId: currentUser(res).id },
    });
    res.json({ data: preferences.parse(stored?.notificationPreferences ?? {}) });
  }),
);

notifications.patch(
  "/preferences",
  asyncRoute(async (req, res) => {
    const userId = currentUser(res).id;
    const notificationPreferences = preferences.required().strict().parse(req.body);
    await prisma.userPreference.upsert({
      where: { userId },
      create: { userId, notificationPreferences },
      update: { notificationPreferences },
    });
    res.json({ data: notificationPreferences });
  }),
);

notifications.patch(
  "/:id",
  asyncRoute(async (req, res) => {
    const { action } = z
      .object({ action: z.enum(["read", "unread", "archive", "restore"]) })
      .strict()
      .parse(req.body);
    const now = new Date();
    const changes = {
      read: { readAt: now },
      unread: { readAt: null },
      archive: { archivedAt: now },
      restore: { archivedAt: null },
    };
    const result = await prisma.notification.updateMany({
      where: { id: z.string().min(1).max(100).parse(req.params.id), userId: currentUser(res).id },
      data: changes[action],
    });
    if (!result.count) throw new AuthError("NOT_FOUND", 404);
    res.json({ data: result });
  }),
);
