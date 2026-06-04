-- DropIndex
DROP INDEX IF EXISTS "inbox_events_provider_event_id_key";

-- AlterTable
ALTER TABLE "inbox_events"
ADD COLUMN IF NOT EXISTS "signature_valid" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "inbox_events_partner_provider_provider_event_id_key"
ON "inbox_events"("partner_id", "provider", "provider_event_id");

-- CreateTable
CREATE TABLE IF NOT EXISTS "webhook_security_events" (
    "id" UUID NOT NULL,
    "provider_code" VARCHAR(80) NOT NULL,
    "source_ip" VARCHAR(64),
    "reason" VARCHAR(160) NOT NULL,
    "raw_payload_hash" VARCHAR(64) NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "webhook_security_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "webhook_security_events_provider_code_received_at_idx"
ON "webhook_security_events"("provider_code", "received_at");
