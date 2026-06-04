-- CreateEnum
CREATE TYPE "PartnerStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DISABLED', 'INACTIVE');

-- CreateEnum
CREATE TYPE "EscrowStatus" AS ENUM ('PENDING_DEPOSIT', 'FUNDS_SECURED', 'DISPATCHED', 'DELIVERED', 'COMPLETED', 'DISPUTE', 'REFUNDED');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "LedgerAccountType" AS ENUM ('BUYER', 'SELLER', 'ESCROW_CONTROL', 'FEE_ARKHE');

-- CreateEnum
CREATE TYPE "PaymentInstructionType" AS ENUM ('DEPOSIT', 'RELEASE', 'REFUND');

-- CreateEnum
CREATE TYPE "PaymentInstructionStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('PARTNER', 'SYSTEM', 'ADMIN', 'WEBHOOK');

-- CreateEnum
CREATE TYPE "OutboxEventStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "InboxEventStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('ESCROW_CREATED', 'STATUS_CHANGED', 'WEBHOOK_RECEIVED', 'WEBHOOK_SENT', 'PARTNER_AUTHENTICATED', 'PARTNER_AUTH_FAILED');

-- CreateTable
CREATE TABLE "partners" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "api_key_hash" VARCHAR(128) NOT NULL,
    "api_key_scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "PartnerStatus" NOT NULL DEFAULT 'ACTIVE',
    "allowed_ips" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "webhook_url" VARCHAR(512),
    "webhook_secret_hash" VARCHAR(128),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escrow_transactions" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "external_reference" VARCHAR(120),
    "idempotency_key" VARCHAR(120) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "EscrowStatus" NOT NULL DEFAULT 'PENDING_DEPOSIT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "buyer_reference" VARCHAR(120) NOT NULL,
    "seller_reference" VARCHAR(120) NOT NULL,
    "description" VARCHAR(512),
    "metadata" JSONB,
    "expires_at" TIMESTAMP(3),
    "funds_secured_at" TIMESTAMP(3),
    "dispatched_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "refunded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "escrow_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_instructions" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "type" "PaymentInstructionType" NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "status" "PaymentInstructionStatus" NOT NULL DEFAULT 'PENDING',
    "provider" VARCHAR(80) NOT NULL,
    "provider_reference" VARCHAR(160),
    "idempotency_key" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_instructions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inbox_events" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "transaction_id" UUID,
    "provider" VARCHAR(80) NOT NULL,
    "provider_event_id" VARCHAR(160) NOT NULL,
    "event_type" VARCHAR(120) NOT NULL,
    "signature" VARCHAR(512),
    "raw_payload" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "InboxEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(512),
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "transaction_id" UUID,
    "event_type" VARCHAR(120) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(512),
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "account_type" "LedgerAccountType" NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "reference" VARCHAR(160) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_logs" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "transaction_id" UUID,
    "action" "AuditAction" NOT NULL,
    "from_status" "EscrowStatus",
    "to_status" "EscrowStatus",
    "actor_type" "AuditActorType" NOT NULL,
    "actor_id" VARCHAR(120),
    "reason" VARCHAR(512),
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "request_id" VARCHAR(80),
    "previous_hash" CHAR(64),
    "current_hash" CHAR(64) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partners_code_key" ON "partners"("code");

-- CreateIndex
CREATE INDEX "escrow_transactions_partner_id_external_reference_idx" ON "escrow_transactions"("partner_id", "external_reference");

-- CreateIndex
CREATE INDEX "escrow_transactions_partner_id_status_idx" ON "escrow_transactions"("partner_id", "status");

-- CreateIndex
CREATE INDEX "escrow_transactions_created_at_idx" ON "escrow_transactions"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "escrow_transactions_partner_id_idempotency_key_key" ON "escrow_transactions"("partner_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "payment_instructions_partner_id_transaction_id_type_status_idx" ON "payment_instructions"("partner_id", "transaction_id", "type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_instructions_partner_id_idempotency_key_key" ON "payment_instructions"("partner_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "inbox_events_provider_event_id_key" ON "inbox_events"("provider_event_id");

-- CreateIndex
CREATE INDEX "inbox_events_status_created_at_idx" ON "inbox_events"("status", "created_at");

-- CreateIndex
CREATE INDEX "inbox_events_partner_id_status_created_at_idx" ON "inbox_events"("partner_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "outbox_events_status_created_at_idx" ON "outbox_events"("status", "created_at");

-- CreateIndex
CREATE INDEX "outbox_events_partner_id_status_created_at_idx" ON "outbox_events"("partner_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_partner_id_transaction_id_created_at_idx" ON "ledger_entries"("partner_id", "transaction_id", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_partner_id_account_type_created_at_idx" ON "ledger_entries"("partner_id", "account_type", "created_at");

-- CreateIndex
CREATE INDEX "transaction_logs_partner_id_created_at_idx" ON "transaction_logs"("partner_id", "created_at");

-- CreateIndex
CREATE INDEX "transaction_logs_partner_id_current_hash_idx" ON "transaction_logs"("partner_id", "current_hash");

-- CreateIndex
CREATE INDEX "transaction_logs_transaction_id_created_at_idx" ON "transaction_logs"("transaction_id", "created_at");

-- AddForeignKey
ALTER TABLE "escrow_transactions" ADD CONSTRAINT "escrow_transactions_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_instructions" ADD CONSTRAINT "payment_instructions_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_instructions" ADD CONSTRAINT "payment_instructions_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "escrow_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inbox_events" ADD CONSTRAINT "inbox_events_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inbox_events" ADD CONSTRAINT "inbox_events_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "escrow_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "escrow_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "escrow_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_logs" ADD CONSTRAINT "transaction_logs_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_logs" ADD CONSTRAINT "transaction_logs_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "escrow_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
