/*
  Warnings:

  - You are about to drop the column `provider` on the `payment_instructions` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[provider_code,idempotency_key]` on the table `payment_instructions` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `currency` to the `payment_instructions` table without a default value. This is not possible if the table is not empty.
  - Added the required column `provider_code` to the `payment_instructions` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "payment_instructions_partner_id_idempotency_key_key";

-- DropIndex
DROP INDEX "payment_instructions_partner_id_transaction_id_type_status_idx";

-- AlterTable
ALTER TABLE "payment_instructions" DROP COLUMN "provider",
ADD COLUMN     "currency" CHAR(3) NOT NULL,
ADD COLUMN     "failure_code" VARCHAR(120),
ADD COLUMN     "failure_message" VARCHAR(512),
ADD COLUMN     "provider_code" VARCHAR(80) NOT NULL,
ALTER COLUMN "idempotency_key" SET DATA TYPE VARCHAR(160);

-- CreateIndex
CREATE INDEX "payment_instructions_partner_id_status_idx" ON "payment_instructions"("partner_id", "status");

-- CreateIndex
CREATE INDEX "payment_instructions_transaction_id_idx" ON "payment_instructions"("transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_instructions_provider_code_idempotency_key_key" ON "payment_instructions"("provider_code", "idempotency_key");
