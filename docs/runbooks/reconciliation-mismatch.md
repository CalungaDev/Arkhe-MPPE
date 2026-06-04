# Reconciliation Mismatch

## Symptoms

- Reconciliation run reports mismatches.
- `arkhe_reconciliation_critical_open_total` rises.

## Impact

- Internal state diverges from provider truth.

## Check

- mismatch type
- provider reference
- transaction state

## Immediate actions

1. Confirm the provider record.
2. Confirm the escrow and payment instruction status.

## Fix

- Correct the underlying state if the provider is authoritative.
- Mark the item resolved with a note after review.

## Validate

- Mismatch count returns to zero or expected baseline.
