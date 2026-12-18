-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "accountId" TEXT,
    "categoryId" TEXT,
    "start" TEXT NOT NULL,
    "end" TEXT,
    "notes" TEXT,
    "color" TEXT NOT NULL,
    "notify" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetRevision" (
    "budgetId" TEXT NOT NULL,
    "effective" TEXT NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "threshold" INTEGER NOT NULL,
    "rollover" BOOLEAN NOT NULL,
    "reset" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "BudgetRevision_pkey" PRIMARY KEY ("budgetId","effective")
);

-- CreateTable
CREATE TABLE "SavingsGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "accountId" TEXT,
    "target" DECIMAL(19,4) NOT NULL,
    "planned" DECIMAL(19,4) NOT NULL,
    "deadline" TEXT,
    "priority" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "notes" TEXT,
    "notify" BOOLEAN NOT NULL DEFAULT true,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "achievedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavingsGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoalEntry" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "withdrawal" BOOLEAN NOT NULL,
    "day" TEXT NOT NULL,
    "notes" TEXT,
    "reference" TEXT,
    "correctedAt" TIMESTAMP(3),
    "replaces" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Budget_userId_currency_archivedAt_idx" ON "Budget"("userId", "currency", "archivedAt");

-- CreateIndex
CREATE INDEX "SavingsGoal_userId_currency_archivedAt_idx" ON "SavingsGoal"("userId", "currency", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SavingsGoal_id_userId_key" ON "SavingsGoal"("id", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "GoalEntry_replaces_key" ON "GoalEntry"("replaces");

-- CreateIndex
CREATE INDEX "GoalEntry_userId_goalId_day_idx" ON "GoalEntry"("userId", "goalId", "day");

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetRevision" ADD CONSTRAINT "BudgetRevision_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "Budget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsGoal" ADD CONSTRAINT "SavingsGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsGoal" ADD CONSTRAINT "SavingsGoal_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalEntry" ADD CONSTRAINT "GoalEntry_goalId_userId_fkey" FOREIGN KEY ("goalId", "userId") REFERENCES "SavingsGoal"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Budget" ADD CHECK ("end" IS NULL OR "end">=start);
ALTER TABLE "BudgetRevision" ADD CHECK (amount>0 AND threshold BETWEEN 1 AND 99);
ALTER TABLE "SavingsGoal" ADD CHECK (target>0 AND planned>=0);
ALTER TABLE "GoalEntry" ADD CHECK (amount>0);
ALTER TABLE "Notification" DROP CONSTRAINT safe_action,
 ADD CONSTRAINT safe_action CHECK (action IN ('/accounts','/transactions','/account','/profile') OR action ~ '^/(budgets|goals)/[A-Za-z0-9_-]{1,100}$');
