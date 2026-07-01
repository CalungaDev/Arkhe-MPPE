-- CreateEnum
CREATE TYPE "PartnerStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DISABLED', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ApiKeyStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "EscrowStatus" AS ENUM ('DRAFT', 'PENDING_DEPOSIT', 'FUNDS_SECURED', 'DEPOSIT_FAILED', 'DEPOSIT_EXPIRED', 'FULFILLMENT_PENDING', 'DISPATCHED', 'DELIVERED', 'INSPECTION_WINDOW', 'RELEASE_PENDING', 'RELEASE_FAILED', 'COMPLETED', 'DISPUTE', 'REFUND_PENDING', 'REFUND_FAILED', 'REFUNDED', 'CANCELLED', 'MANUAL_REVIEW');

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
CREATE TYPE "OutboxEventStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'DEAD_LETTER');

-- CreateEnum
CREATE TYPE "InboxEventStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED', 'DEAD_LETTER');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('ESCROW_CREATED', 'STATUS_CHANGED', 'WEBHOOK_RECEIVED', 'WEBHOOK_SENT', 'PARTNER_AUTHENTICATED', 'PARTNER_AUTH_FAILED', 'EVIDENCE_RECORDED', 'INSPECTION_STARTED', 'INSPECTION_ACCEPTED', 'INSPECTION_REJECTED', 'INSPECTION_AUTO_RELEASED');

-- CreateEnum
CREATE TYPE "ReconciliationRunStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReconciliationMismatchType" AS ENUM ('MISSING_IN_PROVIDER', 'MISSING_IN_ARKHE', 'AMOUNT_MISMATCH', 'CURRENCY_MISMATCH', 'STATUS_MISMATCH', 'DUPLICATE_PROVIDER_REFERENCE', 'LEDGER_OUT_OF_BALANCE', 'ESCROW_STATE_INCONSISTENT', 'UNKNOWN_PAYMENT_INSTRUCTION');

-- CreateEnum
CREATE TYPE "ReconciliationSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "PartnerPaymentProviderStatus" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "EscrowEvidenceType" AS ENUM ('PAYMENT_PROOF', 'DELIVERY_PROOF', 'BUYER_CONFIRMATION', 'SELLER_CONFIRMATION', 'CHAT_EXPORT', 'SYSTEM_EVENT');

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
    "webhook_secret" VARCHAR(128),
    "webhook_secret_hash" VARCHAR(128),
    "signing_secret" VARCHAR(256),
    "default_provider_code" VARCHAR(80),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_payment_providers" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "provider_code" VARCHAR(80) NOT NULL,
    "status" "PartnerPaymentProviderStatus" NOT NULL DEFAULT 'ACTIVE',
    "config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partner_payment_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_api_keys" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "key_prefix" VARCHAR(24) NOT NULL,
    "key_hash" VARCHAR(128) NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ApiKeyStatus" NOT NULL DEFAULT 'ACTIVE',
    "not_before" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoked_reason" VARCHAR(240),
    "last_used_at" TIMESTAMP(3),
    "last_used_ip" VARCHAR(64),
    "request_signature_required" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partner_api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_request_nonces" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "nonce" VARCHAR(160) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_request_nonces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escrow_policies" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "inspection_window_hours" INTEGER NOT NULL DEFAULT 72,
    "auto_release" BOOLEAN NOT NULL DEFAULT true,
    "allow_partial_refund" BOOLEAN NOT NULL DEFAULT false,
    "requires_proof" BOOLEAN NOT NULL DEFAULT true,
    "max_dispute_days" INTEGER NOT NULL DEFAULT 7,
    "refund_mode" VARCHAR(20) NOT NULL DEFAULT 'FULL',
    "delivery_confirmation" VARCHAR(20) NOT NULL DEFAULT 'BUYER',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "escrow_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escrow_transactions" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "policy_id" UUID,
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
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(120),

    CONSTRAINT "escrow_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_instructions" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "type" "PaymentInstructionType" NOT NULL,
    "status" "PaymentInstructionStatus" NOT NULL DEFAULT 'PENDING',
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "provider_code" VARCHAR(80) NOT NULL,
    "provider_reference" VARCHAR(160),
    "idempotency_key" VARCHAR(160) NOT NULL,
    "failure_code" VARCHAR(120),
    "failure_message" VARCHAR(512),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(120),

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
    "signature_valid" BOOLEAN NOT NULL DEFAULT false,
    "raw_payload" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "InboxEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 10,
    "next_attempt_at" TIMESTAMP(3),
    "last_error" VARCHAR(512),
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(120),

    CONSTRAINT "inbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_security_events" (
    "id" UUID NOT NULL,
    "provider_code" VARCHAR(80) NOT NULL,
    "source_ip" VARCHAR(64),
    "reason" VARCHAR(160) NOT NULL,
    "raw_payload_hash" VARCHAR(64) NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_security_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "transaction_id" UUID,
    "aggregate_type" VARCHAR(80) NOT NULL,
    "aggregate_id" UUID NOT NULL,
    "event_type" VARCHAR(120) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 10,
    "next_attempt_at" TIMESTAMP(3),
    "last_error" VARCHAR(512),
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(120),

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
    "ledger_hash" CHAR(64),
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

-- CreateTable
CREATE TABLE "escrow_evidence" (
    "id" UUID NOT NULL,
    "escrow_id" UUID NOT NULL,
    "actor" VARCHAR(120) NOT NULL,
    "type" "EscrowEvidenceType" NOT NULL,
    "storage_url" VARCHAR(512),
    "checksum" VARCHAR(128),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "escrow_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_sessions" (
    "id" UUID NOT NULL,
    "escrow_id" UUID NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "accepted_at" TIMESTAMP(3),
    "accepted_by" VARCHAR(120),
    "auto_released" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_runs" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "provider_code" VARCHAR(80) NOT NULL,
    "business_date" TIMESTAMP(3) NOT NULL,
    "status" "ReconciliationRunStatus" NOT NULL DEFAULT 'RUNNING',
    "total_arkhe_records" INTEGER NOT NULL DEFAULT 0,
    "total_provider_records" INTEGER NOT NULL DEFAULT 0,
    "total_matched_records" INTEGER NOT NULL DEFAULT 0,
    "total_mismatches" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "failed_reason" VARCHAR(512),
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(120),

    CONSTRAINT "reconciliation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_items" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "transaction_id" UUID,
    "payment_instruction_id" UUID,
    "provider_code" VARCHAR(80) NOT NULL,
    "provider_reference" VARCHAR(160),
    "mismatch_type" "ReconciliationMismatchType" NOT NULL,
    "severity" "ReconciliationSeverity" NOT NULL DEFAULT 'MEDIUM',
    "arkhe_amount_minor" BIGINT,
    "provider_amount_minor" BIGINT,
    "currency" CHAR(3),
    "arkhe_status" VARCHAR(80),
    "provider_status" VARCHAR(80),
    "details" JSONB,
    "resolved_at" TIMESTAMP(3),
    "resolution_note" VARCHAR(512),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reconciliation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_export_batches" (
    "id" UUID NOT NULL,
    "from_audit_log_id" UUID NOT NULL,
    "to_audit_log_id" UUID NOT NULL,
    "from_created_at" TIMESTAMP(3) NOT NULL,
    "to_created_at" TIMESTAMP(3) NOT NULL,
    "record_count" INTEGER NOT NULL,
    "batch_hash" VARCHAR(128) NOT NULL,
    "previous_batch_hash" VARCHAR(128),
    "signing_key_id" VARCHAR(160) NOT NULL,
    "signature" TEXT NOT NULL,
    "storage_uri" VARCHAR(512) NOT NULL,
    "storage_checksum" VARCHAR(128) NOT NULL,
    "exported_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified_at" TIMESTAMP(3),

    CONSTRAINT "audit_export_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partners_code_key" ON "partners"("code");

-- CreateIndex
CREATE INDEX "partner_payment_providers_partner_id_status_idx" ON "partner_payment_providers"("partner_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "partner_payment_providers_partner_id_provider_code_key" ON "partner_payment_providers"("partner_id", "provider_code");

-- CreateIndex
CREATE INDEX "partner_api_keys_partner_id_status_idx" ON "partner_api_keys"("partner_id", "status");

-- CreateIndex
CREATE INDEX "partner_api_keys_key_prefix_idx" ON "partner_api_keys"("key_prefix");

-- CreateIndex
CREATE UNIQUE INDEX "partner_api_keys_partner_id_key_prefix_key" ON "partner_api_keys"("partner_id", "key_prefix");

-- CreateIndex
CREATE INDEX "partner_request_nonces_expires_at_idx" ON "partner_request_nonces"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "partner_request_nonces_partner_id_nonce_key" ON "partner_request_nonces"("partner_id", "nonce");

-- CreateIndex
CREATE INDEX "escrow_policies_partner_id_idx" ON "escrow_policies"("partner_id");

-- CreateIndex
CREATE INDEX "escrow_transactions_partner_id_external_reference_idx" ON "escrow_transactions"("partner_id", "external_reference");

-- CreateIndex
CREATE INDEX "escrow_transactions_partner_id_status_idx" ON "escrow_transactions"("partner_id", "status");

-- CreateIndex
CREATE INDEX "escrow_transactions_partner_id_status_updated_at_idx" ON "escrow_transactions"("partner_id", "status", "updated_at");

-- CreateIndex
CREATE INDEX "escrow_transactions_partner_id_created_at_idx" ON "escrow_transactions"("partner_id", "created_at");

-- CreateIndex
CREATE INDEX "escrow_transactions_policy_id_idx" ON "escrow_transactions"("policy_id");

-- CreateIndex
CREATE INDEX "escrow_transactions_created_at_idx" ON "escrow_transactions"("created_at");

-- CreateIndex
CREATE INDEX "escrow_transactions_status_locked_at_idx" ON "escrow_transactions"("status", "locked_at");

-- CreateIndex
CREATE UNIQUE INDEX "escrow_transactions_partner_id_idempotency_key_key" ON "escrow_transactions"("partner_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "payment_instructions_partner_id_status_idx" ON "payment_instructions"("partner_id", "status");

-- CreateIndex
CREATE INDEX "payment_instructions_partner_id_provider_code_status_update_idx" ON "payment_instructions"("partner_id", "provider_code", "status", "updated_at");

-- CreateIndex
CREATE INDEX "payment_instructions_partner_id_provider_code_created_at_idx" ON "payment_instructions"("partner_id", "provider_code", "created_at");

-- CreateIndex
CREATE INDEX "payment_instructions_partner_id_transaction_id_status_creat_idx" ON "payment_instructions"("partner_id", "transaction_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "payment_instructions_provider_code_provider_reference_idx" ON "payment_instructions"("provider_code", "provider_reference");

-- CreateIndex
CREATE INDEX "payment_instructions_status_updated_at_idx" ON "payment_instructions"("status", "updated_at");

-- CreateIndex
CREATE INDEX "payment_instructions_transaction_id_idx" ON "payment_instructions"("transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_instructions_partner_id_provider_code_idempotency_k_key" ON "payment_instructions"("partner_id", "provider_code", "idempotency_key");

-- CreateIndex
CREATE INDEX "inbox_events_status_created_at_idx" ON "inbox_events"("status", "created_at");

-- CreateIndex
CREATE INDEX "inbox_events_status_next_attempt_at_created_at_idx" ON "inbox_events"("status", "next_attempt_at", "created_at");

-- CreateIndex
CREATE INDEX "inbox_events_status_next_attempt_at_updated_at_created_at_idx" ON "inbox_events"("status", "next_attempt_at", "updated_at", "created_at");

-- CreateIndex
CREATE INDEX "inbox_events_status_locked_at_idx" ON "inbox_events"("status", "locked_at");

-- CreateIndex
CREATE INDEX "inbox_events_partner_id_status_created_at_idx" ON "inbox_events"("partner_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "inbox_events_partner_id_transaction_id_status_created_at_idx" ON "inbox_events"("partner_id", "transaction_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "inbox_events_partner_id_provider_status_idx" ON "inbox_events"("partner_id", "provider", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inbox_events_partner_id_provider_provider_event_id_key" ON "inbox_events"("partner_id", "provider", "provider_event_id");

-- CreateIndex
CREATE INDEX "webhook_security_events_provider_code_received_at_idx" ON "webhook_security_events"("provider_code", "received_at");

-- CreateIndex
CREATE INDEX "outbox_events_status_next_attempt_at_idx" ON "outbox_events"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "outbox_events_status_next_attempt_at_created_at_idx" ON "outbox_events"("status", "next_attempt_at", "created_at");

-- CreateIndex
CREATE INDEX "outbox_events_status_locked_at_idx" ON "outbox_events"("status", "locked_at");

-- CreateIndex
CREATE INDEX "outbox_events_partner_id_status_idx" ON "outbox_events"("partner_id", "status");

-- CreateIndex
CREATE INDEX "outbox_events_partner_id_status_created_at_idx" ON "outbox_events"("partner_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "outbox_events_partner_id_transaction_id_status_created_at_idx" ON "outbox_events"("partner_id", "transaction_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "outbox_events_aggregate_type_aggregate_id_status_created_at_idx" ON "outbox_events"("aggregate_type", "aggregate_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_partner_id_transaction_id_created_at_idx" ON "ledger_entries"("partner_id", "transaction_id", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_partner_id_transaction_id_idx" ON "ledger_entries"("partner_id", "transaction_id");

-- CreateIndex
CREATE INDEX "ledger_entries_transaction_id_created_at_idx" ON "ledger_entries"("transaction_id", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_partner_id_created_at_idx" ON "ledger_entries"("partner_id", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_partner_id_account_type_created_at_idx" ON "ledger_entries"("partner_id", "account_type", "created_at");

-- CreateIndex
CREATE INDEX "transaction_logs_partner_id_created_at_idx" ON "transaction_logs"("partner_id", "created_at");

-- CreateIndex
CREATE INDEX "transaction_logs_partner_id_current_hash_idx" ON "transaction_logs"("partner_id", "current_hash");

-- CreateIndex
CREATE INDEX "transaction_logs_transaction_id_created_at_idx" ON "transaction_logs"("transaction_id", "created_at");

-- CreateIndex
CREATE INDEX "escrow_evidence_escrow_id_created_at_idx" ON "escrow_evidence"("escrow_id", "created_at");

-- CreateIndex
CREATE INDEX "escrow_evidence_escrow_id_type_idx" ON "escrow_evidence"("escrow_id", "type");

-- CreateIndex
CREATE INDEX "inspection_sessions_escrow_id_created_at_idx" ON "inspection_sessions"("escrow_id", "created_at");

-- CreateIndex
CREATE INDEX "inspection_sessions_escrow_id_starts_at_idx" ON "inspection_sessions"("escrow_id", "starts_at");

-- CreateIndex
CREATE INDEX "reconciliation_runs_partner_id_provider_code_business_date_idx" ON "reconciliation_runs"("partner_id", "provider_code", "business_date");

-- CreateIndex
CREATE INDEX "reconciliation_items_partner_id_mismatch_type_idx" ON "reconciliation_items"("partner_id", "mismatch_type");

-- CreateIndex
CREATE INDEX "reconciliation_items_partner_id_transaction_id_idx" ON "reconciliation_items"("partner_id", "transaction_id");

-- CreateIndex
CREATE INDEX "reconciliation_items_partner_id_payment_instruction_id_idx" ON "reconciliation_items"("partner_id", "payment_instruction_id");

-- CreateIndex
CREATE INDEX "reconciliation_items_run_id_idx" ON "reconciliation_items"("run_id");

-- CreateIndex
CREATE INDEX "reconciliation_items_provider_reference_idx" ON "reconciliation_items"("provider_reference");

-- CreateIndex
CREATE INDEX "audit_export_batches_exported_at_idx" ON "audit_export_batches"("exported_at");

-- AddForeignKey
ALTER TABLE "partner_payment_providers" ADD CONSTRAINT "partner_payment_providers_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_api_keys" ADD CONSTRAINT "partner_api_keys_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_request_nonces" ADD CONSTRAINT "partner_request_nonces_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escrow_policies" ADD CONSTRAINT "escrow_policies_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escrow_transactions" ADD CONSTRAINT "escrow_transactions_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escrow_transactions" ADD CONSTRAINT "escrow_transactions_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "escrow_policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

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

-- AddForeignKey
ALTER TABLE "escrow_evidence" ADD CONSTRAINT "escrow_evidence_escrow_id_fkey" FOREIGN KEY ("escrow_id") REFERENCES "escrow_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_sessions" ADD CONSTRAINT "inspection_sessions_escrow_id_fkey" FOREIGN KEY ("escrow_id") REFERENCES "escrow_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_items" ADD CONSTRAINT "reconciliation_items_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "reconciliation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_items" ADD CONSTRAINT "reconciliation_items_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
