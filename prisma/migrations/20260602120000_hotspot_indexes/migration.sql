CREATE INDEX IF NOT EXISTS "payment_instructions_partner_id_transaction_id_status_created_at_idx"
ON "payment_instructions" ("partner_id", "transaction_id", "status", "created_at");

CREATE INDEX IF NOT EXISTS "inbox_events_partner_id_transaction_id_status_created_at_idx"
ON "inbox_events" ("partner_id", "transaction_id", "status", "created_at");

CREATE INDEX IF NOT EXISTS "outbox_events_partner_id_transaction_id_status_created_at_idx"
ON "outbox_events" ("partner_id", "transaction_id", "status", "created_at");

CREATE INDEX IF NOT EXISTS "ledger_entries_transaction_id_created_at_idx"
ON "ledger_entries" ("transaction_id", "created_at");

CREATE INDEX IF NOT EXISTS "reconciliation_items_partner_id_transaction_id_idx"
ON "reconciliation_items" ("partner_id", "transaction_id");

CREATE INDEX IF NOT EXISTS "reconciliation_items_partner_id_payment_instruction_id_idx"
ON "reconciliation_items" ("partner_id", "payment_instruction_id");
