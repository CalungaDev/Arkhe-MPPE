# Rollback Deploy

## Symptoms

- New release causes errors or latency regression.

## Impact

- Production stability is degraded.

## Check

- deployment logs
- health checks
- recent error spike

## Immediate actions

1. Stop the new release.
2. Restore the previous image tag or compose revision.
3. Re-run migrations only if schema compatibility is guaranteed.

## Fix

- Roll back to the last known good build.
- Restore backup if data was changed incompatibly.

## Validate

- Health checks pass.
- Error rate returns to baseline.
