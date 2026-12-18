BEGIN;
UPDATE "User" SET "preferredLanguage"='en' WHERE "preferredLanguage" NOT IN ('en','hi');
UPDATE "UserPreference" SET language='en' WHERE language NOT IN ('en','hi');
UPDATE "Language" SET "isEnabled"=code IN ('en','hi'), "isDefault"=code='en';
ALTER TABLE "User" ADD CONSTRAINT supported_language CHECK ("preferredLanguage" IN ('en','hi'));
ALTER TABLE "UserPreference" ADD CONSTRAINT supported_preference CHECK (language IN ('en','hi'));
CREATE TYPE "NotificationPriority" AS ENUM ('LOW','NORMAL','HIGH','URGENT');
ALTER TABLE "Notification"
 ADD COLUMN priority "NotificationPriority" NOT NULL DEFAULT 'NORMAL',
 ADD COLUMN metadata JSONB NOT NULL DEFAULT '{}',
 ADD COLUMN action TEXT,
 ADD CONSTRAINT safe_action CHECK (action IN ('/accounts','/transactions','/account','/profile')),
 ADD CONSTRAINT bounded_metadata CHECK (jsonb_typeof(metadata)='object' AND octet_length(metadata::text)<=1024);
UPDATE "Notification" SET category='profile' WHERE event='profileUpdated';
UPDATE "Notification" SET priority='HIGH' WHERE event IN ('passwordReset','mfaEnabled');
UPDATE "Notification" SET priority='URGENT' WHERE event='mfaDisabled';
UPDATE "Notification" SET action=CASE category WHEN 'profile' THEN '/profile' WHEN 'transactions' THEN '/transactions' WHEN 'accounts' THEN '/accounts' WHEN 'security' THEN '/account' END WHERE event <> 'registered';
CREATE INDEX "Notification_userId_archivedAt_priority_createdAt_idx" ON "Notification"("userId","archivedAt",priority,"createdAt");
COMMIT;
