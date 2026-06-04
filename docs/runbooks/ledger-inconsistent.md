# Ledger Inconsistent

## Symptoms

- Ledger balance check fails.
- Audit or reconciliation shows imbalance.

## Impact

- Financial integrity is at risk.

## Check

- ledger entries for the transaction
- status transition history
- recent retries

## Immediate actions

1. Freeze manual financial operations for the affected partner.
2. Confirm whether the issue is a partial write or a replay.

## Fix

- Rebuild from the canonical transaction history only.
- Escalate if the discrepancy cannot be explained.

## Validate

- Double-entry balance is restored.
