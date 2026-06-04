# Webhook Duplicate

## Symptoms

- Same PSP event arrives more than once.
- Inbox shows duplicate delivery attempts.

## Impact

- Should be idempotent if the inbox key is working.

## Check

- `InboxEvent` uniqueness
- webhook security logs

## Immediate actions

1. Confirm the duplicate is the same provider event id.
2. Verify the second event was ignored.

## Fix

- No data fix should be needed if idempotency is intact.

## Validate

- Single state transition only.
- No double ledger posting.
