-- Multi-tenant hardening: idempotency must be tenant-scoped.
-- Old unique: (provider_code, idempotency_key)
-- New unique: (partner_id, provider_code, idempotency_key)

DROP INDEX IF EXISTS "payment_instructions_provider_code_idempotency_key_key";
DROP INDEX IF EXISTS "provider_instruction_idempotency_unique";

CREATE UNIQUE INDEX IF NOT EXISTS "payment_instructions_partner_id_provider_code_idempotency_key_key"
ON "payment_instructions"("partner_id", "provider_code", "idempotency_key");
