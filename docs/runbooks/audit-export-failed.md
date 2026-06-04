# Audit Export Failed

## Symptoms

- Audit export worker logs an error.
- Export lag grows.

## Impact

- Export chain may fall behind operational truth.

## Check

- `arkhe_audit_export_lag_seconds`
- `arkhe_audit_export_failures_total`
- export failure logs
- audit export lag
- storage checksum mismatch

## Immediate actions

1. Confirm storage availability.
2. Confirm signing provider availability.
3. Confirm disk space on the export volume.

## Fix

- Re-run export after the storage issue is fixed.
- Do not overwrite an existing file with a different hash.

## Validate

- New batch is exported and verified.
