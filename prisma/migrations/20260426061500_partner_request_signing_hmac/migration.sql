ALTER TABLE "partner_api_keys"
ADD COLUMN IF NOT EXISTS "request_signature_required" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "partner_request_nonces" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "nonce" VARCHAR(160) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_request_nonces_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "partner_nonce_unique"
ON "partner_request_nonces"("partner_id", "nonce");

CREATE INDEX IF NOT EXISTS "partner_request_nonces_expires_at_idx"
ON "partner_request_nonces"("expires_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'partner_request_nonces_partner_id_fkey'
  ) THEN
    ALTER TABLE "partner_request_nonces"
    ADD CONSTRAINT "partner_request_nonces_partner_id_fkey"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
