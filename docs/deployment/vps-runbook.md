# VPS Runbook

## Preparation

1. Provision a clean Linux VPS.
2. Install Docker Engine and Docker Compose v2.
3. Open only ports 80 and 443.
4. Keep Postgres and Redis private.
5. Point DNS to the VPS IP.

## Files

- `.env.production`
- `docker-compose.prod.yml`
- `Dockerfile`
- `Caddyfile`

## Start

1. Copy `.env.production.example` to `.env.production`.
2. Fill all secrets and host values.
3. Run `scripts/deploy-vps.sh`.
4. Run `scripts/run-migrations.sh` if migrations were not run automatically.

## Validation

- `GET /api/v1/ops/health/live`
- `GET /api/v1/ops/health/ready` with `x-internal-api-key`
- Check app logs.
- Check Postgres and Redis health.

## First admin

1. Use the admin bootstrap flow already present in the app.
2. Confirm admin auth works.
3. Create the first partner.

## Backup and restore

- Backup: `scripts/backup-db.sh`
- Restore: `scripts/restore-db.sh <backup.sql>`

## Rollback

1. Stop the new stack.
2. Restore the previous image tag or release bundle.
3. Restore the last known good database backup if required.
4. Re-run migrations only if the schema is compatible.

## Notes

- The app is behind Caddy.
- Do not expose internal operational endpoints without the internal key.
- Keep a tested backup before every deploy.
- `ALLOW_LOCAL_SECRETS_IN_PRODUCTION=true` and `ALLOW_LOCAL_AUDIT_SIGNING_IN_PRODUCTION=true` are VPS interim controls. Replace them with Vault, HSM or KMS-backed modes when available.
