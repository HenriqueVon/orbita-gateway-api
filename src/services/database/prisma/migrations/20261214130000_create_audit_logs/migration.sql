-- CreateEnum
CREATE TYPE "AuditStatus" AS ENUM ('PENDING', 'SUCCESS', 'BUDGET_EXCEEDED', 'BUDGET_NOT_CONFIGURED', 'MODEL_TIMEOUT', 'MODEL_ERROR', 'TEAM_ACCESS_DENIED');

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "team_id" TEXT,
    "user_id" TEXT NOT NULL,
    "status" "AuditStatus" NOT NULL,
    "task_type" VARCHAR(20) NOT NULL,
    "model" VARCHAR(30),
    "complexity" INTEGER,
    "input_length" INTEGER NOT NULL,
    "cost_cents" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_created_at_id_idx" ON "audit_logs"("tenant_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_team_id_idx" ON "audit_logs"("team_id");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs"("user_id");

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_team_id_tenant_id_fkey" FOREIGN KEY ("team_id", "tenant_id") REFERENCES "teams"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_tenant_id_fkey" FOREIGN KEY ("user_id", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity the Prisma schema cannot express. A request that has not finished has no completion instant; a
-- request for a team the user is not in is the only one without a team; sizes and costs are never negative.
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_completed_at_check" CHECK (("status" = 'PENDING') = ("completed_at" IS NULL));
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_team_id_check" CHECK (("team_id" IS NULL) = ("status" = 'TEAM_ACCESS_DENIED'));
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_sizes_check" CHECK ("cost_cents" >= 0 AND "input_length" >= 0 AND ("complexity" IS NULL OR "complexity" >= 0));

-- Append-only: a row is never deleted, and the only change it accepts is the completion of a PENDING request
-- (status, cost and completion instant). TRUNCATE is not covered, so a test database can still be reset.
CREATE FUNCTION "audit_logs_guard"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: a row cannot be deleted';
  END IF;

  IF OLD."status" <> 'PENDING' THEN
    RAISE EXCEPTION 'audit_logs is append-only: only a PENDING row can be completed';
  END IF;

  IF NEW."id" <> OLD."id"
    OR NEW."tenant_id" <> OLD."tenant_id"
    OR NEW."team_id" IS DISTINCT FROM OLD."team_id"
    OR NEW."user_id" <> OLD."user_id"
    OR NEW."task_type" <> OLD."task_type"
    OR NEW."model" IS DISTINCT FROM OLD."model"
    OR NEW."complexity" IS DISTINCT FROM OLD."complexity"
    OR NEW."input_length" <> OLD."input_length"
    OR NEW."created_at" <> OLD."created_at" THEN
    RAISE EXCEPTION 'audit_logs is append-only: only the status, the cost and the completion instant can change';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_logs_guard" BEFORE UPDATE OR DELETE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION "audit_logs_guard"();
