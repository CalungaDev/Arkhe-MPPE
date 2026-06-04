DO $$
BEGIN
  ALTER TYPE "InboxEventStatus" ADD VALUE IF NOT EXISTS 'PROCESSING';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TYPE "InboxEventStatus" ADD VALUE IF NOT EXISTS 'DEAD_LETTER';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "inbox_events"
  ADD COLUMN IF NOT EXISTS "max_attempts" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "next_attempt_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "locked_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "locked_by" VARCHAR(120);

CREATE INDEX IF NOT EXISTS "partner_payment_providers_partner_id_status_idx"
  ON "partner_payment_providers"("partner_id", "status");

CREATE INDEX IF NOT EXISTS "escrow_transactions_partner_id_status_updated_at_idx"
  ON "escrow_transactions"("partner_id", "status", "updated_at");

CREATE INDEX IF NOT EXISTS "escrow_transactions_partner_id_created_at_idx"
  ON "escrow_transactions"("partner_id", "created_at");

CREATE INDEX IF NOT EXISTS "payment_instructions_partner_id_provider_code_status_updated_at_idx"
  ON "payment_instructions"("partner_id", "provider_code", "status", "updated_at");

CREATE INDEX IF NOT EXISTS "payment_instructions_partner_id_provider_code_created_at_idx"
  ON "payment_instructions"("partner_id", "provider_code", "created_at");

CREATE INDEX IF NOT EXISTS "payment_instructions_provider_code_provider_reference_idx"
  ON "payment_instructions"("provider_code", "provider_reference");

CREATE INDEX IF NOT EXISTS "payment_instructions_status_updated_at_idx"
  ON "payment_instructions"("status", "updated_at");

CREATE INDEX IF NOT EXISTS "inbox_events_status_next_attempt_at_created_at_idx"
  ON "inbox_events"("status", "next_attempt_at", "created_at");

CREATE INDEX IF NOT EXISTS "inbox_events_partner_id_provider_status_idx"
  ON "inbox_events"("partner_id", "provider", "status");

CREATE INDEX IF NOT EXISTS "outbox_events_status_next_attempt_at_created_at_idx"
  ON "outbox_events"("status", "next_attempt_at", "created_at");

CREATE INDEX IF NOT EXISTS "outbox_events_aggregate_type_aggregate_id_status_created_at_idx"
  ON "outbox_events"("aggregate_type", "aggregate_id", "status", "created_at");

CREATE INDEX IF NOT EXISTS "ledger_entries_partner_id_transaction_id_idx"
  ON "ledger_entries"("partner_id", "transaction_id");

CREATE INDEX IF NOT EXISTS "ledger_entries_partner_id_created_at_idx"
  ON "ledger_entries"("partner_id", "created_at");
