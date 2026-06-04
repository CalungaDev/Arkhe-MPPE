# Production Hardening

## Partner access

- `NODE_ENV=production` must be fail-closed.
- Every active partner API key must require HMAC signing.
- Every active partner must have a non-empty IP allowlist.
- Requests must provide `x-partner-id`, `x-api-key`, `x-timestamp`, `x-nonce`, `x-signature`.
- Invalid UUID in `x-partner-id` must be rejected before any database lookup.

## Internal operations

- `/ops/health/live` may stay public.
- `/ops/health/ready` and `/ops/metrics` must be protected by `x-internal-api-key`.
- `/admin/*`, `/reconciliation/*` and `/audit-export/*` must stay behind admin auth.

## Audit export

- Production export storage must be WORM-capable.
- Local HMAC signing is allowed only with `ALLOW_LOCAL_AUDIT_SIGNING_IN_PRODUCTION=true`.
- Export base directory should be mounted at `/var/lib/arkhe/audit-exports`.
- Local HMAC plus filesystem WORM mode is an intermediate VPS control, not full regulatory WORM or HSM assurance.

## Deploy

- Use `docker compose -f docker-compose.prod.yml up -d --build`.
- Run `scripts/run-migrations.sh` after deployment.
- Keep a tested backup and restore flow.
- Never expose Postgres or Redis directly to the internet.

## Secrets

- Never commit real secrets.
- `SECRETS_PROVIDER=local` in production requires `ALLOW_LOCAL_SECRETS_IN_PRODUCTION=true`.
- Keep `OPS_INTERNAL_API_KEY` strong and unique.
- Rotate partner API keys and webhook secrets through admin flows.
