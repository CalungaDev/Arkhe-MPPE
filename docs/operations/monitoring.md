# Monitoring

## Health

- `GET /api/v1/ops/health/live`
- `GET /api/v1/ops/health/ready` with `x-internal-api-key`

## Metrics

- `arkhe_outbox_backlog_total`
- `arkhe_outbox_dead_letter_total`
- `arkhe_inbox_dead_letter_total`
- `arkhe_payment_unknown_total`
- `arkhe_psp_timeout_total`
- `arkhe_psp_unknown_total`
- `arkhe_reconciliation_critical_open_total`
- `arkhe_reconciliation_mismatch_total`
- `arkhe_partner_auth_failures_total`
- `arkhe_auth_failures_recent_total`
- `arkhe_physical_otp_locked_total`
- `arkhe_audit_export_lag_seconds`
- `arkhe_audit_export_failures_total`
- `arkhe_ledger_unbalanced_total`
- `arkhe_escrow_transactions_by_status{status="..."}`

## Alerts

- ledger imbalance
- reconciliation mismatch
- outbox dead-letter
- inbox dead-letter
- audit export failed
- auth failure spike
- PSP timeout
- PSP unknown status
- worker failure

## Log fields

- `traceId`
- `operation`
- `partnerId` hash or masked value
- `transactionId` hash or masked value
- `providerCode`
- `status`
- `latencyMs`
- `errorCode`
- `traceId`

## Operator checks

1. Confirm live probe.
2. Confirm ready probe with internal key.
3. Inspect dead-letter counts.
4. Inspect reconciliation mismatches.
5. Inspect audit export lag.
