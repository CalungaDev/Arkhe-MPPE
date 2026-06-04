ALTER TABLE "partner_api_keys"
ALTER COLUMN "request_signature_required" SET DEFAULT true;

UPDATE "partner_api_keys"
SET "request_signature_required" = true
WHERE "status" = 'ACTIVE';
