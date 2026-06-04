# PSP Unavailable

## Symptoms

- Payment instructions stay in `PENDING`, `PROCESSING` or `UNKNOWN`.
- Outbox grows.
- Webhook confirmations stop arriving.

## Impact

- Deposits, releases and refunds may be delayed.

## Check

- `arkhe_payment_unknown_total`
- `arkhe_outbox_backlog_total`
- PSP timeout logs

## Immediate actions

1. Confirm provider incident.
2. Pause non-essential manual retries.
3. Verify webhook worker health.

## Fix

- Retry once the provider recovers.
- Run reconciliation for the affected window.

## Validate

- Unknown statuses shrink.
- Outbox backlog returns to normal.
