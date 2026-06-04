# Outbox Stuck

## Symptoms

- Outbox backlog grows and does not drain.
- Events stay in `FAILED` or `PROCESSING`.

## Impact

- PSP actions and partner webhooks may stall.

## Check

- `arkhe_outbox_backlog_total`
- `arkhe_outbox_dead_letter_total`
- worker logs

## Immediate actions

1. Confirm worker process is alive.
2. Confirm Redis and database connectivity.
3. Check for poison payloads.

## Fix

- Restart the worker if it crashed.
- Requeue dead-letter events only after root cause is understood.

## Validate

- Backlog drains.
- No repeated dead letters.
