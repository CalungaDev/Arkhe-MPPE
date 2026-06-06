# PSP Pilot Reconciliation

## Purpose
Reconciliation compares Arkhe records with PSP execution evidence to detect missing events, mismatches and duplicates.

## When to run
- End of pilot day
- After major batch activity
- Before go-live signoff

## How to run
Use `POST /api/v1/admin/reconciliation/run` with:
- `partnerId`
- optional `providerCode`
- optional `businessDate`

## Compare
- escrow amount
- currency
- instruction type
- provider reference
- technical status
- ledger entries

## Expected states
- matched
- pending
- failed
- unknown

## Manual review cases
- duplicate provider reference
- missing event
- amount mismatch
- currency mismatch
- status mismatch

## Close criteria
- all critical mismatches resolved or explicitly accepted
- evidence stored for audit
- daily reconciliation signed off by operations

