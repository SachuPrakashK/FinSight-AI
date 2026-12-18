import { languages } from "../auth/auth.validation.js";
import {
  recordNotification,
  preferences as notificationSettings,
} from "../notifications/service.js";
import express from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { asyncRoute } from "../auth/http.js";
import { currentUser, requireAuth, userResponse } from "../auth/session.service.js";
export const users = express.Router();

users.get("/me", requireAuth, (_request, response) =>
  response.json({ data: { user: userResponse(currentUser(response)) } }),
);
users.patch(
  "/me",
  requireAuth,
  asyncRoute(async (request, response) => {
    const data = z
      .object({
        name: z.string().trim().min(2).max(80).optional(),
        preferredLanguage: languages.optional(),
        preferredCurrency: z
          .string()
          .regex(/^[A-Z]{3}$/)
          .optional(),
      })
      .parse(request.body);
    const settings = { language: data.preferredLanguage, currency: data.preferredCurrency };
    const current = currentUser(response);
    const user = await prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: current.id },
        data: { ...data, preference: { upsert: { create: settings, update: settings } } },
      });
      if (data.name && saved.name !== current.name) {
        await recordNotification(tx, current.id, "profileUpdated", saved.updatedAt.toISOString());
      } else if (
        saved.preferredLanguage !== current.preferredLanguage ||
        saved.preferredCurrency !== current.preferredCurrency
      ) {
        await recordNotification(
          tx,
          current.id,
          "preferencesUpdated",
          saved.updatedAt.toISOString(),
        );
      }
      return saved;
    });
    return response.json({ data: { user: userResponse(user) } });
  }),
);
users.get(
  "/preferences",
  requireAuth,
  asyncRoute(async (_request, response) => {
    const user = currentUser(response);
    const preferences = await prisma.userPreference.findUnique({ where: { userId: user.id } });
    return response.json({
      data: {
        language: user.preferredLanguage,
        currency: user.preferredCurrency,
        dateFormat: preferences?.dateFormat ?? "dd/MM/yyyy",
        timezone: preferences?.timezone ?? "Asia/Kolkata",
        notificationPreferences: preferences?.notificationPreferences ?? {},
      },
    });
  }),
);
users.patch(
  "/preferences",
  requireAuth,
  asyncRoute(async (request, response) => {
    const body = z
      .object({
        language: languages.optional(),
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/)
          .optional(),
        dateFormat: z.string().min(1).max(32).optional(),
        timezone: z.string().min(1).max(64).optional(),
        notificationPreferences: notificationSettings.strict().optional(),
      })
      .parse(request.body);
    const userId = currentUser(response).id;
    const [user, preferences] = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(body.language ? { preferredLanguage: body.language } : {}),
          ...(body.currency ? { preferredCurrency: body.currency } : {}),
        },
      });
      const preferences = await tx.userPreference.upsert({
        where: { userId },
        create: { userId, ...body },
        update: body,
      });
      const current = currentUser(response);
      if (
        user.preferredLanguage !== current.preferredLanguage ||
        user.preferredCurrency !== current.preferredCurrency
      )
        await recordNotification(tx, userId, "preferencesUpdated", user.updatedAt.toISOString());
      return [user, preferences] as const;
    });
    return response.json({ data: { user: userResponse(user), preferences } });
  }),
);
