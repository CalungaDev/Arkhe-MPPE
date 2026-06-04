-- AlterTable
ALTER TABLE "partner_api_keys" ALTER COLUMN "updated_at" DROP DEFAULT;

-- RenameIndex
ALTER INDEX "inbox_events_partner_provider_provider_event_id_key" RENAME TO "inbox_events_partner_id_provider_provider_event_id_key";

-- RenameIndex
ALTER INDEX "partner_nonce_unique" RENAME TO "partner_request_nonces_partner_id_nonce_key";

-- RenameIndex
ALTER INDEX "payment_instructions_partner_id_provider_code_idempotency_key_k" RENAME TO "payment_instructions_partner_id_provider_code_idempotency_k_key";

-- RenameIndex
ALTER INDEX "payment_instructions_partner_id_provider_code_status_updated_at" RENAME TO "payment_instructions_partner_id_provider_code_status_update_idx";
