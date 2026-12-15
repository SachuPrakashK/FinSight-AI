-- AlterTable
ALTER TABLE "Account" ADD COLUMN     "color" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "icon" TEXT,
ADD COLUMN     "institution" TEXT;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "parentId" TEXT,
ADD COLUMN     "translationKey" TEXT;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "destinationId" TEXT,
ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "fee" DECIMAL(19,4) NOT NULL DEFAULT 0,
ADD COLUMN     "merchant" TEXT,
ADD COLUMN     "originalId" TEXT,
ADD COLUMN     "payment" TEXT NOT NULL DEFAULT 'other',
ADD COLUMN     "splits" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "Tag" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerRequest" (
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "result" JSONB NOT NULL,

    CONSTRAINT "LedgerRequest_pkey" PRIMARY KEY ("userId","key")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tag_userId_name_key" ON "Tag"("userId", "name");

-- CreateIndex
CREATE INDEX "Receipt_transactionId_idx" ON "Receipt"("transactionId");

-- CreateIndex
CREATE INDEX "Transaction_userId_originalId_idx" ON "Transaction"("userId", "originalId");

-- CreateIndex
CREATE INDEX "Transaction_userId_destinationId_idx" ON "Transaction"("userId", "destinationId");

-- CreateIndex
CREATE INDEX "Transaction_userId_deletedAt_transactionDate_idx" ON "Transaction"("userId", "deletedAt", "transactionDate");

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
UPDATE "Category" SET "translationKey"=name WHERE "isDefault";
ALTER TABLE "Transaction"
 ADD CHECK ("fee" >= 0 AND "accountId" <> "destinationId") NOT VALID,
 ADD FOREIGN KEY ("destinationId") REFERENCES "Account"(id) ON DELETE CASCADE,
 ADD FOREIGN KEY ("originalId") REFERENCES "Transaction"(id) ON DELETE CASCADE;
ALTER TABLE "Category" ADD FOREIGN KEY ("parentId") REFERENCES "Category"(id) ON DELETE SET NULL;
ALTER TABLE "Tag" ADD FOREIGN KEY ("userId") REFERENCES "User"(id) ON DELETE CASCADE;
ALTER TABLE "LedgerRequest" ADD FOREIGN KEY ("userId") REFERENCES "User"(id) ON DELETE CASCADE;
