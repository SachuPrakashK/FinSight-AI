ALTER TABLE "User"
  ADD COLUMN "deactivatedAt" TIMESTAMP(3),
  ADD COLUMN "pendingSecret" TEXT,
  ADD COLUMN "pendingSessionId" TEXT,
  ADD COLUMN "pendingUntil" TIMESTAMP(3);