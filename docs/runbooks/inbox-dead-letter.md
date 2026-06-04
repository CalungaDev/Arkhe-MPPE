# Inbox Dead Letter

## Symptoms

- Provider events stop processing.
- `InboxEvent` moves to `DEAD_LETTER`.

## Impact

- Some transactions may remain stale until replayed.

## Check

- inbox dead-letter count
- last error reason

## Immediate actions

1. Confirm whether the event is malformed or genuinely failed.
2. Check if signature validation failed.

## Fix

- Repair the payload if possible.
- Replay through the admin path after correction.

## Validate

- Event moves to `PROCESSED`.
