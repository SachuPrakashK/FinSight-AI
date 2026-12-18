import { recordNotification } from "../notifications/service.js";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { prisma } from "../db.js";
import { currentUser, requireAuth } from "../auth/session.service.js";
import { asyncRoute, AuthError } from "../auth/http.js";

export const avatar = Router();
avatar.use(requireAuth);

avatar.get(
  "/",
  asyncRoute(async (_req, res) => {
    const image = await prisma.profileImage.findUnique({ where: { userId: currentUser(res).id } });
    if (!image) throw new AuthError("NOT_FOUND", 404);
    res
      .set("Cross-Origin-Resource-Policy", "same-site")
      .type("image/webp")
      .send(Buffer.from(image.content));
  }),
);

avatar.post(
  "/",
  asyncRoute(async (req, res) => {
    const { base64 } = z
      .object({
        base64: z
          .string()
          .max(840000)
          .regex(/^[A-Za-z0-9+/]+={0,2}$/),
      })
      .strict()
      .parse(req.body);
    const processor = sharp(Buffer.from(base64, "base64"), { limitInputPixels: 16_000_000 });
    const content = await (async () => {
      try {
        const metadata = await processor.metadata();
        if (
          !metadata.format ||
          !["jpeg", "png", "webp"].includes(metadata.format) ||
          !metadata.width ||
          !metadata.height ||
          metadata.width > 4096 ||
          metadata.height > 4096 ||
          (metadata.pages ?? 1) > 1
        )
          throw new Error("Unsupported image");
        return await processor
          .rotate()
          .resize(256, 256, { fit: "cover" })
          .webp({ quality: 82 })
          .toBuffer();
      } catch {
        throw new AuthError("INVALID_FILE");
      }
    })();
    const userId = currentUser(res).id;
    const version = randomUUID();
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { avatarUrl: "/users/avatar?v=" + version },
      });
      await tx.profileImage.upsert({
        where: { userId },
        create: { userId, content, version },
        update: { content, version },
      });
      await recordNotification(tx, userId, "photoUpdated", version);
    });
    res.status(201).json({ data: { version } });
  }),
);

avatar.delete(
  "/",
  asyncRoute(async (_req, res) => {
    const userId = currentUser(res).id;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { avatarUrl: null } });
      const removed = await tx.profileImage.deleteMany({ where: { userId } });
      if (removed.count) await recordNotification(tx, userId, "photoRemoved", randomUUID());
    });
    res.json({ data: {} });
  }),
);
