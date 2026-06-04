CREATE OR REPLACE FUNCTION prevent_mutation_ledger_entries() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries e append-only: operacao % nao permitida', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_mutation_transaction_logs() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'transaction_logs e append-only: operacao % nao permitida', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ledger_entries_immutable ON ledger_entries;
CREATE TRIGGER trg_ledger_entries_immutable
BEFORE UPDATE OR DELETE ON ledger_entries
FOR EACH ROW
EXECUTE FUNCTION prevent_mutation_ledger_entries();

DROP TRIGGER IF EXISTS trg_transaction_logs_immutable ON transaction_logs;
CREATE TRIGGER trg_transaction_logs_immutable
BEFORE UPDATE OR DELETE ON transaction_logs
FOR EACH ROW
EXECUTE FUNCTION prevent_mutation_transaction_logs();
