-- CreateTable
CREATE TABLE "team_budgets" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "monthly_limit_cents" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "team_budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_budget_usages" (
    "id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "period_start" DATE NOT NULL,
    "used_cents" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "team_budget_usages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "team_budgets_team_id_key" ON "team_budgets"("team_id");

-- CreateIndex
CREATE INDEX "team_budgets_tenant_id_idx" ON "team_budgets"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_budgets_team_id_tenant_id_key" ON "team_budgets"("team_id", "tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_budget_usages_team_id_period_start_key" ON "team_budget_usages"("team_id", "period_start");

-- AddForeignKey
ALTER TABLE "team_budgets" ADD CONSTRAINT "team_budgets_team_id_tenant_id_fkey" FOREIGN KEY ("team_id", "tenant_id") REFERENCES "teams"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_budget_usages" ADD CONSTRAINT "team_budget_usages_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team_budgets"("team_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Integrity the Prisma schema cannot express: a budget is a positive limit, and a usage never goes below zero
ALTER TABLE "team_budgets" ADD CONSTRAINT "team_budgets_monthly_limit_cents_check" CHECK ("monthly_limit_cents" > 0);
ALTER TABLE "team_budget_usages" ADD CONSTRAINT "team_budget_usages_used_cents_check" CHECK ("used_cents" >= 0);
