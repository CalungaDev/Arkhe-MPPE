# Webhook Out of Order

## Symptoms

- A later PSP event arrives before an earlier one.
- The current state does not match the delivery order.

## Impact

- The inbox must preserve consistency.

## Check

- `InboxEvent.status`
- payment instruction history

## Immediate actions

1. Confirm the event sequence from the provider.
2. Check whether reconciliation already corrected the state.

## Fix

- Replay the missing older event if needed.
- Run reconciliation for the affected transaction.

## Validate

- Final state matches the provider.
