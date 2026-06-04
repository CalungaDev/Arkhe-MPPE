ALTER TYPE "OutboxEventStatus" ADD VALUE IF NOT EXISTS 'PROCESSING';
ALTER TYPE "OutboxEventStatus" ADD VALUE IF NOT EXISTS 'DEAD_LETTER';

ALTER TABLE "outbox_events"
ADD COLUMN IF NOT EXISTS "aggregate_type" VARCHAR(80),
ADD COLUMN IF NOT EXISTS "aggregate_id" UUID,
ADD COLUMN IF NOT EXISTS "max_attempts" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN IF NOT EXISTS "next_attempt_at" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "locked_at" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "locked_by" VARCHAR(120);

UPDATE "outbox_events"
SET "aggregate_type" = COALESCE("aggregate_type", CASE WHEN "transaction_id" IS NULL THEN 'PARTNER' ELSE 'ESCROW_TRANSACTION' END),
    "aggregate_id" = COALESCE("aggregate_id", COALESCE("transaction_id", "partner_id"));

ALTER TABLE "outbox_events"
ALTER COLUMN "aggregate_type" SET NOT NULL,
ALTER COLUMN "aggregate_id" SET NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'outbox_events'
      AND column_name = 'sent_at'
  ) THEN
    ALTER TABLE "outbox_events" RENAME COLUMN "sent_at" TO "published_at";
  ELSIF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'outbox_events'
      AND column_name = 'published_at'
  ) THEN
    ALTER TABLE "outbox_events" ADD COLUMN "published_at" TIMESTAMP(3);
  END IF;
END $$;

DROP INDEX IF EXISTS "outbox_events_status_created_at_idx";
DROP INDEX IF EXISTS "outbox_events_partner_id_status_created_at_idx";

CREATE INDEX IF NOT EXISTS "outbox_events_status_next_attempt_at_idx"
ON "outbox_events"("status", "next_attempt_at");

CREATE INDEX IF NOT EXISTS "outbox_events_partner_id_status_idx"
ON "outbox_events"("partner_id", "status");

CREATE INDEX IF NOT EXISTS "outbox_events_partner_id_status_created_at_idx"
ON "outbox_events"("partner_id", "status", "created_at");
