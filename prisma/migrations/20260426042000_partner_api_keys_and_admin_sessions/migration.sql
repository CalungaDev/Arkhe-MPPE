DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type
    WHERE typname = 'ApiKeyStatus'
  ) THEN
    CREATE TYPE "ApiKeyStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "partner_api_keys" (
  "id" UUID NOT NULL,
  "partner_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "key_prefix" VARCHAR(24) NOT NULL,
  "key_hash" VARCHAR(128) NOT NULL,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" "ApiKeyStatus" NOT NULL DEFAULT 'ACTIVE',
  "not_before" TIMESTAMP(3),
  "expires_at" TIMESTAMP(3),
  "revoked_at" TIMESTAMP(3),
  "revoked_reason" VARCHAR(240),
  "last_used_at" TIMESTAMP(3),
  "last_used_ip" VARCHAR(64),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "partner_api_keys_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "partner_api_keys_partner_id_status_idx"
ON "partner_api_keys"("partner_id", "status");

CREATE INDEX IF NOT EXISTS "partner_api_keys_key_prefix_idx"
ON "partner_api_keys"("key_prefix");

CREATE UNIQUE INDEX IF NOT EXISTS "partner_api_keys_partner_id_key_prefix_key"
ON "partner_api_keys"("partner_id", "key_prefix");

ALTER TABLE "partner_api_keys"
ADD CONSTRAINT "partner_api_keys_partner_id_fkey"
FOREIGN KEY ("partner_id") REFERENCES "partners"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
