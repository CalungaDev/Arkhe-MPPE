ALTER TABLE "partners"
ADD COLUMN IF NOT EXISTS "default_provider_code" VARCHAR(80);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PartnerPaymentProviderStatus') THEN
    CREATE TYPE "PartnerPaymentProviderStatus" AS ENUM ('ACTIVE', 'DISABLED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "partner_payment_providers" (
  "id" UUID NOT NULL,
  "partner_id" UUID NOT NULL,
  "provider_code" VARCHAR(80) NOT NULL,
  "status" "PartnerPaymentProviderStatus" NOT NULL DEFAULT 'ACTIVE',
  "config" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "partner_payment_providers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "partner_payment_providers_partner_id_provider_code_key"
ON "partner_payment_providers"("partner_id", "provider_code");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'partner_payment_providers_partner_id_fkey'
  ) THEN
    ALTER TABLE "partner_payment_providers"
    ADD CONSTRAINT "partner_payment_providers_partner_id_fkey"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReconciliationRunStatus') THEN
    CREATE TYPE "ReconciliationRunStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReconciliationMismatchType') THEN
    CREATE TYPE "ReconciliationMismatchType" AS ENUM (
      'MISSING_IN_PROVIDER',
      'MISSING_IN_ARKHE',
      'AMOUNT_MISMATCH',
      'CURRENCY_MISMATCH',
      'STATUS_MISMATCH',
      'DUPLICATE_PROVIDER_REFERENCE',
      'LEDGER_OUT_OF_BALANCE',
      'ESCROW_STATE_INCONSISTENT',
      'UNKNOWN_PAYMENT_INSTRUCTION'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReconciliationSeverity') THEN
    CREATE TYPE "ReconciliationSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "reconciliation_runs" (
  "id" UUID NOT NULL,
  "partner_id" UUID NOT NULL,
  "provider_code" VARCHAR(80) NOT NULL,
  "business_date" TIMESTAMP(3) NOT NULL,
  "status" "ReconciliationRunStatus" NOT NULL DEFAULT 'RUNNING',
  "total_arkhe_records" INTEGER NOT NULL DEFAULT 0,
  "total_provider_records" INTEGER NOT NULL DEFAULT 0,
  "total_matched_records" INTEGER NOT NULL DEFAULT 0,
  "total_mismatches" INTEGER NOT NULL DEFAULT 0,
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMP(3),
  "failed_reason" VARCHAR(512),

  CONSTRAINT "reconciliation_runs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "reconciliation_runs_partner_id_provider_code_business_date_idx"
ON "reconciliation_runs"("partner_id", "provider_code", "business_date");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'reconciliation_runs_partner_id_fkey'
  ) THEN
    ALTER TABLE "reconciliation_runs"
    ADD CONSTRAINT "reconciliation_runs_partner_id_fkey"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "reconciliation_items" (
  "id" UUID NOT NULL,
  "run_id" UUID NOT NULL,
  "partner_id" UUID NOT NULL,
  "transaction_id" UUID,
  "payment_instruction_id" UUID,
  "provider_code" VARCHAR(80) NOT NULL,
  "provider_reference" VARCHAR(160),
  "mismatch_type" "ReconciliationMismatchType" NOT NULL,
  "severity" "ReconciliationSeverity" NOT NULL DEFAULT 'MEDIUM',
  "arkhe_amount_minor" BIGINT,
  "provider_amount_minor" BIGINT,
  "currency" CHAR(3),
  "arkhe_status" VARCHAR(80),
  "provider_status" VARCHAR(80),
  "details" JSONB,
  "resolved_at" TIMESTAMP(3),
  "resolution_note" VARCHAR(512),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "reconciliation_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "reconciliation_items_partner_id_mismatch_type_idx"
ON "reconciliation_items"("partner_id", "mismatch_type");

CREATE INDEX IF NOT EXISTS "reconciliation_items_run_id_idx"
ON "reconciliation_items"("run_id");

CREATE INDEX IF NOT EXISTS "reconciliation_items_provider_reference_idx"
ON "reconciliation_items"("provider_reference");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'reconciliation_items_run_id_fkey'
  ) THEN
    ALTER TABLE "reconciliation_items"
    ADD CONSTRAINT "reconciliation_items_run_id_fkey"
    FOREIGN KEY ("run_id") REFERENCES "reconciliation_runs"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'reconciliation_items_partner_id_fkey'
  ) THEN
    ALTER TABLE "reconciliation_items"
    ADD CONSTRAINT "reconciliation_items_partner_id_fkey"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "audit_export_batches" (
  "id" UUID NOT NULL,
  "from_audit_log_id" UUID NOT NULL,
  "to_audit_log_id" UUID NOT NULL,
  "from_created_at" TIMESTAMP(3) NOT NULL,
  "to_created_at" TIMESTAMP(3) NOT NULL,
  "record_count" INTEGER NOT NULL,
  "batch_hash" VARCHAR(128) NOT NULL,
  "previous_batch_hash" VARCHAR(128),
  "signing_key_id" VARCHAR(160) NOT NULL,
  "signature" TEXT NOT NULL,
  "storage_uri" VARCHAR(512) NOT NULL,
  "storage_checksum" VARCHAR(128) NOT NULL,
  "exported_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "verified_at" TIMESTAMP(3),

  CONSTRAINT "audit_export_batches_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "audit_export_batches_exported_at_idx"
ON "audit_export_batches"("exported_at");
