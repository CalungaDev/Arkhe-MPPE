# Arkhe Core — Operational Runbook

> Versão 0.1.0 | Production-ready | Última atualização: 2026-06-29

## 1. Architecture Overview

Arkhe Core runs as a Docker Compose stack with four services:

| Service | Role | Port | Persistence |
|---------|------|------|-------------|
| `app` | NestJS API + workers | 3000 (internal) | Audit exports (`/var/lib/arkhe/audit-exports`) |
| `postgres` | PostgreSQL 16 | 5432 (internal) | `pg_data` volume |
| `redis` | Redis 7 (rate limiting, throttler storage) | 6379 (internal) | `redis_data` volume (AOF enabled) |
| `caddy` | Reverse proxy + auto-TLS | 80, 443 | `caddy_data`, `caddy_config` |

All services communicate over the internal `arkhe-private` bridge network. Only Caddy is exposed to the internet.

### Workers (run inside `app` via `@nestjs/schedule`)

| Worker | Frequency | Function |
|--------|-----------|----------|
| OutboxWorker | Every 1s | Dispatches pending outbox events to partner webhooks |
| WebhookDispatcherWorker | Every 1s | Dedicated webhook dispatch (newer channel) |
| InboxRetryWorker | Every 1s | Retries failed inbound provider events |
| EscrowInspectionWindowWorker | Every 1min | Auto-releases escrows after inspection window expires |
| DepositExpirationWorker | Every 1min | Expires PENDING_DEPOSIT escrows past their deadline |
| EscrowAutoReleaseWorker | Every 1min | Evaluates policies and auto-releases or sends to manual review |
| ReconciliationWorker | Every 1min | Reconciles UNKNOWN payment instructions |
| PaymentInstructionReconciliationWorker | Every 1min | Resolves PROCESSING/UNKNOWN/PENDING/FAILED instructions |
| LedgerIntegrityWorker | Every 30min | Verifies hash chain integrity of ledger entries |
| OperationsMonitoringWorker | Every 1min | Evaluates alert thresholds and sends notifications |
| AuditExportWorker | Every 1min | Exports audit logs in signed batches (if auto-export enabled) |

---

## 2. Initial Setup

### 2.1 Prerequisites

- Docker 24+ and Docker Compose v2
- A domain pointed at the server (for Caddy auto-TLS)
- At least 2 GB RAM, 10 GB disk

### 2.2 First Deploy

```bash
# 1. Clone and enter the project
cd /opt/arkhe-core

# 2. Copy the production env template
cp .env.production.example .env.production

# 3. Edit .env.production — at minimum change:
#    - APP_DOMAIN (your domain)
#    - CADDY_EMAIL (for Let's Encrypt)
#    - POSTGRES_PASSWORD
#    - DATABASE_URL (match POSTGRES_PASSWORD)
#    - All secrets: API_KEY_PEPPER, ADMIN_AUTH_PASSWORD_HASH, ADMIN_AUTH_TOKEN_SECRET,
#      PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY, AUDIT_EXPORT_SIGNING_SECRET,
#      ESCROW_OTP_PEPPER
nano .env.production

# 4. Build and start all services
./scripts/deploy-vps.sh

# 5. Verify health
curl -s http://localhost:3000/api/v1/ops/health/live
curl -s -H "x-internal-api-key: $OPS_INTERNAL_API_KEY" http://localhost:3000/api/v1/ops/health/ready
```

### 2.3 Local Development

```bash
# Start PostgreSQL and Redis
docker compose up -d postgres redis

# Run setup (creates .env, installs deps, generates Prisma, migrates)
./setup.sh

# Start dev server
npm run start:dev
```

---

## 3. Health & Monitoring

### 3.1 Health Endpoints

| Endpoint | Auth | Description |
|----------|------|-------------|
| `GET /api/v1/ops/health/live` | None | Basic liveness — returns `{ status: "ok" }` |
| `GET /api/v1/ops/health/ready` | `x-internal-api-key` | Deep readiness — checks DB connectivity, migration status, worker heartbeats |
| `GET /api/v1/ops/metrics` | `x-internal-api-key` | Prometheus-format metrics |

Example readiness response:
```json
{
  "ready": true,
  "checks": {
    "database": { "status": "ok" },
    "migrations": { "status": "ok", "appliedCount": 14 },
    "workers": { "status": "ok" }
  }
}
```

### 3.2 Docker Healthchecks

All services have Docker-level healthchecks:

- **app**: HTTP GET `/api/v1/ops/health/live` every 10s
- **postgres**: `pg_isready` every 10s
- **redis**: `redis-cli ping` every 10s

### 3.3 Alert Thresholds (OperationsMonitoringWorker)

Configure in `.env.production`:

| Variable | Default | Description |
|----------|---------|-------------|
| `OPS_ALERT_OUTBOX_BACKLOG_THRESHOLD` | 1000 | Max outbox backlog before HIGH alert |
| `OPS_ALERT_OUTBOX_DEAD_LETTER_THRESHOLD` | 1 | Any DEAD_LETTER triggers CRITICAL |
| `OPS_ALERT_UNKNOWN_AGE_SECONDS_THRESHOLD` | 900 | Max UNKNOWN instruction age |
| `OPS_ALERT_RECON_CRITICAL_OPEN_THRESHOLD` | 1 | Open CRITICAL reconciliation mismatches |
| `OPS_ALERT_AUTH_FAILURE_THRESHOLD` | 20 | Auth failures in window |
| `OPS_ALERT_SLACK_WEBHOOK_URL` | — | Slack webhook for alert delivery |
| `OPS_ALERT_PAGERDUTY_ROUTING_KEY` | — | PagerDuty routing key |

---

## 4. Worker Management

### 4.1 Enabling / Disabling Workers

All workers can be toggled via environment variables. Set to `"false"` to disable:

| Variable | Worker |
|----------|--------|
| `OUTBOX_WORKER_ENABLED` | OutboxWorker |
| `WEBHOOK_DISPATCHER_WORKER_ENABLED` | WebhookDispatcherWorker |
| `INBOX_RETRY_WORKER_ENABLED` | InboxRetryWorker |
| `ESCROW_INSPECTION_WORKER_ENABLED` | EscrowInspectionWindowWorker |
| `DEPOSIT_EXPIRATION_WORKER_ENABLED` | DepositExpirationWorker |
| `AUDIT_EXPORT_AUTO_ENABLED` | AuditExportWorker |
| `RECONCILIATION_WORKER_ENABLED` | ReconciliationWorker |
| `LEDGER_INTEGRITY_WORKER_ENABLED` | LedgerIntegrityWorker |
| `OPS_ALERT_WORKER_ENABLED` | OperationsMonitoringWorker |

Changes require a restart: `docker compose -f docker-compose.prod.yml restart app`

### 4.2 Worker Tuning

| Variable | Default | Description |
|----------|---------|-------------|
| `OUTBOX_WORKER_BATCH_SIZE` | 50 | Events claimed per cycle |
| `OUTBOX_WORKER_CONCURRENCY` | 5 | Parallel dispatch workers |
| `OUTBOX_LEASE_SECONDS` | 60 | Lock lease duration |
| `OUTBOX_RETRY_BASE_SECONDS` | 30 | Initial retry delay |
| `OUTBOX_RETRY_MAX_SECONDS` | 1800 | Max retry delay |
| `INBOX_RETRY_BATCH_SIZE` | 50 | Failed events claimed per cycle |
| `INBOX_RETRY_CONCURRENCY` | 3 | Parallel retry workers |
| `ESCROW_INSPECTION_WINDOW_SECONDS` | 172800 | Default inspection window (48h) |
| `ESCROW_INSPECTION_AUTORELEASE_BATCH_SIZE` | 50 | Escrows claimed per cycle |
| `DEPOSIT_EXPIRATION_BATCH_SIZE` | 50 | Escrows claimed per cycle |
| `PAYMENT_RECONCILIATION_BATCH_SIZE` | 50 | Instructions claimed per cycle |

### 4.3 Worker Heartbeats

Workers report success/failure via `WorkerHeartbeatService`. The readiness endpoint includes worker health. A worker that consistently fails will appear in the readiness report.

---

## 5. Backup & Restore

### 5.1 Database Backup

```bash
# Creates a timestamped .sql dump in ./backups/
./scripts/backup-db.sh

# Or specify a custom path
./scripts/backup-db.sh /mnt/backups/arkhe-core-$(date -u +%Y%m%d).sql
```

Schedule with cron:
```cron
0 2 * * * cd /opt/arkhe-core && ./scripts/backup-db.sh /mnt/backups/arkhe-core-$(date -u +\%
Y\%m\%dT\%H\%M\%SZ).sql
```

### 5.2 Database Restore

```bash
# Restore from backup (prompts for confirmation)
./scripts/restore-db.sh backups/arkhe-core-20260629T020000Z.sql

# Force restore without confirmation
./scripts/restore-db.sh backups/arkhe-core-20260629T020000Z.sql --force
```

**WARNING**: Restore overwrites the current database. For production incidents, consider restoring to a separate database first and verifying integrity.

### 5.3 Audit Exports Backup

Audit exports are stored in `/var/lib/arkhe/audit-exports` (Docker volume `audit_exports`). Each batch is a signed JSONL file with a hash chain. Back these up alongside the database:

```bash
docker run --rm -v arkhe-core_audit_exports:/data -v /mnt/backups:/backup alpine tar czf /backup/audit-exports-$(date -u +%Y%m%d).tar.gz -C /data .
```

### 5.4 Redis Backup

Redis uses AOF persistence (`--appendonly yes`). The `redis_data` volume contains the AOF file. For disaster recovery, include the Redis volume in your backup strategy.

---

## 6. Common Procedures

### 6.1 Restart the Application

```bash
cd /opt/arkhe-core
docker compose -f docker-compose.prod.yml restart app
```

The app typically restarts in 3-5 seconds. Workers resume on the next tick.

### 6.2 Apply Database Migrations

```bash
cd /opt/arkhe-core
./scripts/run-migrations.sh
```

This runs `npx prisma migrate deploy` inside the app container. Migrations are idempotent and safe to run multiple times.

### 6.3 View Application Logs

```bash
# Tail all services
docker compose -f docker-compose.prod.yml logs -f

# App only, last 200 lines
docker compose -f docker-compose.prod.yml logs --tail=200 app

# Filter for errors
docker compose -f docker-compose.prod.yml logs app | grep ERROR
```

### 6.4 Manually Trigger a Reconciliation Run

```bash
# Get an admin session token first
ADMIN_TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/admin/auth/login \
  -H "content-type: application/json" \
  -d '{"username":"admin","password":"..."}' | jq -r '.accessToken')

# Trigger reconciliation for a partner
curl -s -X POST "http://localhost:3000/api/v1/admin/reconciliation/manual" \
  -H "authorization: Bearer $ADMIN_TOKEN" \
  -H "content-type: application/json" \
  -d '{"partnerId":"...", "providerCode":"SANDBOX_PSP"}'
```

### 6.5 Resend a Dead Letter Event

```bash
# List dead letters
curl -s "http://localhost:3000/api/v1/admin/outbox/dead-letter" \
  -H "authorization: Bearer $ADMIN_TOKEN"

# Retry a specific event
curl -s -X POST "http://localhost:3000/api/v1/admin/outbox/dead-letter/<eventId>/retry" \
  -H "authorization: Bearer $ADMIN_TOKEN"
```

### 6.6 Verify Ledger Hash Chain

```bash
# Verify a specific escrow's ledger chain (partner endpoint)
curl -s "http://localhost:3000/api/v1/escrows/<escrowId>/ledger/verify" \
  -H "x-partner-id: ..." -H "x-api-key: ..."

# Bulk verify recent transactions (admin endpoint)
curl -s "http://localhost:3000/api/v1/admin/escrows/verify-ledger-chain?limit=200" \
  -H "authorization: Bearer $ADMIN_TOKEN"
```

### 6.7 Rotate Secrets

When rotating secrets:

1. Generate new secret: `openssl rand -hex 64`
2. Update `.env.production`
3. Restart the app: `docker compose -f docker-compose.prod.yml restart app`
4. Verify health endpoints

**NOTE**: Rotating `API_KEY_PEPPER` or `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY` will invalidate ALL existing API keys and webhook secrets. Coordinate with partners before rotating these.

---

## 7. Failure Scenarios

### 7.1 Outbox Backlog Growing

**Symptom**: `OPS_ALERT_OUTBOX_BACKLOG_HIGH` fires. Outbox `PENDING` count is above threshold.

**Diagnosis**:
```bash
curl -s "http://localhost:3000/api/v1/admin/outbox/dead-letter" \
  -H "authorization: Bearer $ADMIN_TOKEN"

docker compose -f docker-compose.prod.yml logs app | grep OutboxWorker
```

**Causes & Fixes**:
- **Partner webhook is down**: Outbox retries with exponential backoff (up to 30 min). Events eventually go to DEAD_LETTER. Resend via admin endpoint once partner recovers.
- **Worker disabled**: Check `OUTBOX_WORKER_ENABLED=true` and `WEBHOOK_DISPATCHER_WORKER_ENABLED=true`.
- **Redis unavailable**: Workers use Redis for rate limiting. Check Redis health.

### 7.2 Inbox Events Stuck

**Symptom**: Provider webhooks are received but not processed. Inbox `FAILED` count grows.

**Diagnosis**:
```bash
docker compose -f docker-compose.prod.yml logs app | grep InboxRetryWorker
```

**Causes & Fixes**:
- **Provider signature invalid**: Check `WEBHOOK_PROVIDER_*_SECRET` values match provider configuration.
- **Idempotency violation**: Duplicate `providerEventId` for the same partner+provider. Normal — the event is silently deduplicated.
- **Database contention**: If many events reference the same escrow, serializable transactions may conflict. The worker retries automatically.

### 7.3 Database Connection Failure

**Symptom**: Health check fails. App logs show `PrismaClientInitializationError`.

**Actions**:
```bash
# Check PostgreSQL is running
docker compose -f docker-compose.prod.yml ps postgres

# Check disk space
df -h /var/lib/docker/volumes/arkhe-core_pg_data

# Restart PostgreSQL
docker compose -f docker-compose.prod.yml restart postgres

# Wait for health check, then restart app
docker compose -f docker-compose.prod.yml restart app
```

### 7.4 Redis Connection Failure

**Symptom**: Rate limiting fails open. Workers using Redis throttler fail to start.

**Actions**:
```bash
docker compose -f docker-compose.prod.yml ps redis
docker compose -f docker-compose.prod.yml exec redis redis-cli ping
docker compose -f docker-compose.prod.yml restart redis
docker compose -f docker-compose.prod.yml restart app
```

### 7.5 Ledger Hash Chain Corruption

**Symptom**: `LedgerIntegrityWorker` logs `ALERTA_CRITICO` with corrupted transaction IDs. `LEDGER_CHAIN_INTEGRITY_FAILED` in worker heartbeats.

**Diagnosis**:
```bash
curl -s "http://localhost:3000/api/v1/admin/escrows/verify-ledger-chain?transactionId=<id>" \
  -H "authorization: Bearer $ADMIN_TOKEN"

curl -s "http://localhost:3000/api/v1/admin/escrows/verify-ledger-chain?limit=500" \
  -H "authorization: Bearer $ADMIN_TOKEN"
```

**Actions**:
1. Identify the scope (single transaction or widespread).
2. If single transaction: investigate audit logs for that transaction. Check if any manual DB modification occurred.
3. If widespread: **STOP the app immediately**. This indicates either DB-level tampering or a critical bug in hash computation.
4. Restore from the last known-good backup if tampering is confirmed.
5. Review PostgreSQL access logs for unauthorized access.

### 7.6 Escrow Stuck in a State

**Symptom**: An escrow remains in `PENDING_DEPOSIT`, `INSPECTION_WINDOW`, or `RELEASE_PENDING` beyond expected timeframes.

**Manual Intervention**:
- **PENDING_DEPOSIT past expiresAt**: DepositExpirationWorker handles this. Check `DEPOSIT_EXPIRATION_WORKER_ENABLED`.
- **INSPECTION_WINDOW past endsAt**: EscrowAutoReleaseWorker handles this. Check policy configuration if escrow went to `MANUAL_REVIEW`.
- **RELEASE_PENDING without resolution**: PaymentInstructionReconciliationWorker should resolve it. Manually trigger reconciliation if needed.

---

## 8. Emergency Procedures

### 8.1 Full Service Restart

```bash
cd /opt/arkhe-core
docker compose -f docker-compose.prod.yml down
docker compose -f docker-compose.prod.yml up -d
```

Wait for all healthchecks to pass (~30 seconds). Verify:
```bash
curl -s http://localhost:3000/api/v1/ops/health/live
```

### 8.2 Rollback Deployment

```bash
git checkout <last-known-good-commit-hash>
./scripts/deploy-vps.sh
```

If migrations were applied after the rollback point, you may need to manually revert schema changes or restore from a pre-migration backup.

### 8.3 Database Rollback

```bash
./scripts/restore-db.sh backups/pre-migration-backup.sql --force
```

If using Prisma's migration history, delete the reverted migration row:
```sql
DELETE FROM _prisma_migrations WHERE migration_name = '<name>';
```

### 8.4 Production Hotfix (minimal downtime)

```bash
# Rebuild while old container still running
docker compose -f docker-compose.prod.yml build app

# Rolling restart (~3s interruption)
docker compose -f docker-compose.prod.yml up -d --no-deps app
```

### 8.5 Security Incident — API Key Compromised

```bash
# Revoke the key
curl -s -X POST "http://localhost:3000/api/v1/admin/partners/<partnerId>/revoke-key" \
  -H "authorization: Bearer $ADMIN_TOKEN" \
  -H "content-type: application/json" \
  -d '{"keyId":"<keyId>","reason":"Security incident"}'

# Rotate secrets, issue new key, review audit logs, notify partner
```

---

## 9. Reference: Key Environment Variables

### 9.1 Core

| Variable | Purpose |
|----------|---------|
| `NODE_ENV` | `production` for prod |
| `PORT` | App listen port (3000) |
| `DATABASE_URL` | PostgreSQL connection string |
| `TRUST_PROXY` | Set `true` behind Caddy |
| `CORS_ORIGIN` | Allowed CORS origin(s) |

### 9.2 Secrets & Auth

| Variable | Purpose |
|----------|---------|
| `API_KEY_PEPPER` | Pepper for API key hashing |
| `ADMIN_AUTH_USERNAME` | Admin login username |
| `ADMIN_AUTH_PASSWORD_HASH` | Pre-hashed admin password (SHA-256) |
| `ADMIN_AUTH_PEPPER` | Pepper for admin password hashing |
| `ADMIN_AUTH_TOKEN_SECRET` | HMAC secret for admin session tokens |
| `ADMIN_AUTH_SESSION_TTL_SECONDS` | Admin session duration (900 = 15min) |
| `ADMIN_AUTH_MFA_REQUIRED` | Require MFA for admin login |
| `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY` | Encryption key for partner webhook secrets at rest |
| `ESCROW_OTP_PEPPER` | Pepper for delivery OTP hashing |

### 9.3 Rate Limiting

| Variable | Default | Purpose |
|----------|---------|---------|
| `PARTNER_RATE_LIMIT_MAX_REQUESTS` | 100 | Per-partner request limit |
| `PARTNER_RATE_LIMIT_WINDOW_MS` | 60000 | Rate limit window (1 min) |
| `WEBHOOK_RATE_LIMIT_MAX_REQUESTS` | 300 | Per-IP webhook rate limit |
| `WEBHOOK_RATE_LIMIT_WINDOW_MS` | 60000 | Webhook rate limit window |

### 9.4 Webhook Security

| Variable | Default | Purpose |
|----------|---------|---------|
| `WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS` | 300 | Max age of webhook signature |
| `PARTNER_REQUEST_SIGNATURE_TOLERANCE_SECONDS` | 300 | Max age of partner request signature |
| `PARTNER_SIGNATURE_FAILURE_ALERT_THRESHOLD` | 10 | Signature failures before alert |
| `PARTNER_SIGNATURE_FAILURE_ALERT_WINDOW_SECONDS` | 300 | Alert window for signature failures |

---

## 10. Quick Reference

```bash
# Health check (no auth)
curl -s http://localhost:3000/api/v1/ops/health/live

# Readiness (with internal key)
curl -s -H "x-internal-api-key: $OPS_INTERNAL_API_KEY" \
  http://localhost:3000/api/v1/ops/health/ready | jq .

# View running containers
docker compose -f docker-compose.prod.yml ps

# Tail app logs
docker compose -f docker-compose.prod.yml logs -f --tail=100 app

# Restart app only
docker compose -f docker-compose.prod.yml restart app

# Database backup
./scripts/backup-db.sh

# Database restore
./scripts/restore-db.sh <backup-file.sql>

# Apply migrations
./scripts/run-migrations.sh

# Full redeploy
./scripts/deploy-vps.sh
```
---

## 11. CI/CD Pipeline

### 11.1 Workflows

| Workflow | File | Trigger | Purpose |
|----------|------|---------|---------|
| CI | `.github/workflows/ci.yml` | Push/PR to `main` | Lint, type-check, tests, Docker build |
| Staging Deploy | `.github/workflows/staging-deploy.yml` | Push to `main`, manual dispatch | Build, push to GHCR, deploy to staging, smoke tests |

### 11.2 Pipeline Stages (Staging Deploy)

```
Quality Gates ──► Tests ──► Build & Push ──► Deploy to Staging ──► Smoke Tests
 (lint+tsc)     (jest)   (Docker→GHCR)    (SSH→docker compose)  (curl checks)
```

Each stage depends on the previous. The `test` stage can be skipped via `workflow_dispatch` for emergency hotfixes. Deploy uses a concurrency group so two pushes to `main` in quick succession do not race.

### 11.3 Required GitHub Secrets

Configure these in **Settings → Secrets and variables → Actions → Secrets**:

| Secret | Purpose |
|--------|---------|
| `STAGING_HOST` | Staging server IP or hostname |
| `STAGING_USER` | SSH user (e.g. `deploy`) |
| `STAGING_SSH_PRIVATE_KEY` | SSH private key for deploy user |
| `STAGING_POSTGRES_PASSWORD` | PostgreSQL password for staging |
| `STAGING_API_KEY_PEPPER` | Pepper for API key hashing |
| `STAGING_ADMIN_AUTH_USERNAME` | Admin username |
| `STAGING_ADMIN_AUTH_PASSWORD_HASH` | SHA-256 hash of admin password |
| `STAGING_ADMIN_AUTH_PEPPER` | Pepper for admin auth |
| `STAGING_ADMIN_AUTH_TOKEN_SECRET` | HMAC secret for admin sessions |
| `STAGING_OPS_INTERNAL_API_KEY` | Internal API key for ops endpoints |
| `STAGING_PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY` | Encryption key for partner webhook secrets |
| `STAGING_AUDIT_EXPORT_SIGNING_SECRET` | HMAC secret for audit export signing |
| `STAGING_ESCROW_OTP_PEPPER` | Pepper for delivery OTP |
| `STAGING_WEBHOOK_PROVIDER_SANDBOX_PSP_SECRET` | Webhook secret for sandbox PSP |

### 11.4 Required GitHub Variables

Configure these in **Settings → Secrets and variables → Actions → Variables**:

| Variable | Example | Purpose |
|----------|---------|---------|
| `STAGING_DOMAIN` | `staging.arkhe.example.com` | Domain for the staging environment |
| `CADDY_EMAIL` | `ops@example.com` | Email for Let's Encrypt (Caddy) |

### 11.5 Staging Server Setup

The staging server needs:

```bash
# 1. Create deploy user with SSH key
useradd -m -s /bin/bash deploy
mkdir -p /home/deploy/.ssh
cat > /home/deploy/.ssh/authorized_keys  # paste the public key
chmod 700 /home/deploy/.ssh
chmod 600 /home/deploy/.ssh/authorized_keys

# 2. Install Docker
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy

# 3. Clone the repo
mkdir -p /opt
git clone https://github.com/<org>/arkhe-core.git /opt/arkhe-core
chown -R deploy:deploy /opt/arkhe-core

# 4. Create the Caddyfile for staging
cp /opt/arkhe-core/Caddyfile.staging /opt/arkhe-core/Caddyfile

# 5. Point DNS for STAGING_DOMAIN to the server's IP
```

### 11.6 Manual Deploy

To deploy manually from your machine (bypassing CI):

```bash
# Build and push the image
IMAGE_TAG=$(git rev-parse --short HEAD)
docker build -t ghcr.io/<org>/arkhe-core:$IMAGE_TAG .
docker push ghcr.io/<org>/arkhe-core:$IMAGE_TAG

# SSH to staging and pull
ssh deploy@staging-server
cd /opt/arkhe-core
IMAGE_TAG=<tag> docker compose -f docker-compose.staging.yml up -d --no-deps app
docker compose -f docker-compose.staging.yml exec -T app npx prisma migrate deploy
```

### 11.7 Smoke Test Locally

```bash
# Against a running staging instance
STAGING_BASE_URL=https://staging.arkhe.example.com \
OPS_INTERNAL_API_KEY=<key> \
bash scripts/smoke-test.sh
```
---

## 12. Secrets Management & KMS/Vault Migration Plan

### 12.1 Current Architecture

Arkhe Core uses a pluggable secrets provider selected via `SECRETS_PROVIDER`:

| Provider | `SECRETS_PROVIDER` value | Description |
|----------|--------------------------|-------------|
| Local | `local` | Secrets read from environment variables (`.env`) |
| AWS KMS | `aws-kms` | Secrets decrypted via AWS KMS, configured via `AWS_REGION` |
| HashiCorp Vault | `vault` | Secrets fetched from Vault, configured via `VAULT_ADDR` + `VAULT_TOKEN` |
| HSM | `hsm` | Secrets from a hardware security module, configured via `HSM_GATEWAY_BASE_URL` + `HSM_GATEWAY_TOKEN` |

The `SecretsProvider` interface (`src/common/secrets/secrets-provider.interface.ts`) exposes two operations:
- `getSecret(name)` — retrieve a secret value by name
- `signDigest(keyId, digest)` / `verifySignature(keyId, digest, signature)` — HMAC sign/verify for audit export signing

### 12.2 Staging: Local Provider Security Validation

Staging uses `SECRETS_PROVIDER=local` with the following controls already in place:

| Control | Mechanism |
|---------|-----------|
| Minimum secret length | `ProductionSafetyService` rejects secrets < 32 chars for `API_KEY_PEPPER`, `ADMIN_AUTH_TOKEN_SECRET`, `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY`, `AUDIT_EXPORT_SIGNING_SECRET`; < 24 chars for `OPS_INTERNAL_API_KEY` |
| No secrets in repo | All secrets come from GitHub Actions secrets → `.env.staging` written at deploy time, never committed |
| `.env` files gitignored | `.gitignore` excludes `.env`, `.env.production`, `.env.staging` |
| Staging vs production isolation | Separate Docker volumes, separate DB credentials, separate domains |
| Secrets at rest | In the `.env.staging` file on the server, protected by filesystem permissions (600) |
| Secrets in transit | Encrypted via SSH (deploy) and TLS (Caddy) |

**Validation checklist for staging** (run after each deploy):

```bash
# 1. Confirm .env.staging permissions
ssh deploy@staging-server "ls -la /opt/arkhe-core/.env.staging"
# Expected: -rw------- 1 deploy deploy

# 2. Confirm no secrets in git
git log --all --full-history -- '*.env' '.env*'
# Should only show .env.example and .env.staging.example

# 3. Confirm production safety checks pass in staging
ssh deploy@staging-server "docker compose -f /opt/arkhe-core/docker-compose.staging.yml logs app | grep 'Validacoes de safety'"
# Expected: "Validacoes de safety de producao concluidas."

# 4. Confirm secrets are not logged
ssh deploy@staging-server "docker compose -f /opt/arkhe-core/docker-compose.staging.yml logs app | grep -i 'API_KEY_PEPPER\|ADMIN_AUTH_TOKEN_SECRET\|PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY'"
# Expected: no output
```

### 12.3 Secrets Inventory

Secrets that must be migrated when moving to KMS/Vault:

| Secret | Config key (local) | KMS/Vault name pattern | Rotation impact |
|--------|-------------------|----------------------|-----------------|
| API Key Pepper | `API_KEY_PEPPER` | `prod/arkhe/api-key-pepper` | **Invalidates all API keys** — coordinate with all partners |
| Admin Token Secret | `ADMIN_AUTH_TOKEN_SECRET` | `prod/arkhe/admin/token-signing-secret` | Invalidates all active admin sessions |
| Admin Password Hash | `ADMIN_AUTH_PASSWORD_HASH` | `prod/arkhe/admin/password-hash` | Admin must re-login |
| Admin Auth Pepper | `ADMIN_AUTH_PEPPER` | `prod/arkhe/admin/pepper` | Invalidates all admin sessions |
| Admin MFA Code Hash | `ADMIN_AUTH_MFA_CODE_HASH` | `prod/arkhe/admin/mfa-hash` | MFA codes re-verify |
| Partner Webhook Encryption Key | `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY` | `prod/arkhe/webhook/encryption-key` | **Invalidates all stored partner webhook secrets** |
| Audit Export Signing Secret | `AUDIT_EXPORT_SIGNING_SECRET` | `prod/arkhe/audit/signing-secret` | New audit batches use new key; old batches still verifiable with old key |
| OTP Pepper | `ESCROW_OTP_PEPPER` | `prod/arkhe/escrow/otp-pepper` | Invalidates all active delivery OTPs |
| OPS Internal API Key | `OPS_INTERNAL_API_KEY` | `prod/arkhe/ops/internal-api-key` | Update monitoring/alerting systems |
| PSP Webhook Secrets | `WEBHOOK_PROVIDER_*_SECRET` | `prod/arkhe/webhook/<provider>` | Provider webhooks fail until provider is updated |

### 12.4 AWS KMS Migration Steps

**Prerequisites**: AWS account with KMS permissions, `AWS_REGION` configured.

1. **Create KMS keys**:
   ```bash
   aws kms create-key --description "Arkhe Core secrets encryption key"
   # Save the Key ID and Alias ARN
   aws kms create-alias --alias-name alias/arkhe-core-secrets --target-key-id <key-id>
   ```

2. **Encrypt each secret**:
   ```bash
   aws kms encrypt --key-id alias/arkhe-core-secrets --plaintext "$(echo -n 'your-secret-value' | base64)" --output text --query CiphertextBlob
   # Store the output as the value in AWS SSM Parameter Store or directly in .env as base64
   ```

3. **Update `.env.production`**:
   ```bash
   SECRETS_PROVIDER=aws-kms
   AWS_REGION=eu-west-1
   ARKHE_API_KEY_PEPPER_SECRET_NAME=prod/arkhe/api-key-pepper
   ARKHE_ADMIN_TOKEN_SECRET_NAME=prod/arkhe/admin/token-signing-secret
   ARKHE_ADMIN_USERNAME_SECRET_NAME=prod/arkhe/admin/username
   ARKHE_ADMIN_PASSWORD_HASH_SECRET_NAME=prod/arkhe/admin/password-hash
   ARKHE_ADMIN_PEPPER_SECRET_NAME=prod/arkhe/admin/pepper
   ARKHE_ADMIN_MFA_CODE_HASH_SECRET_NAME=prod/arkhe/admin/mfa-hash
   ALLOW_LOCAL_SECRETS_IN_PRODUCTION=false
   ```

4. **Deploy with zero downtime**:
   ```bash
   # Start new container alongside old one (different port for transition)
   # Verify new container starts and reads secrets from KMS
   # Switch Caddy to new container
   # Stop old container
   ```

5. **Verify**:
   ```bash
   curl -s https://arkhe.example.com/api/v1/ops/health/ready | jq .ready
   # Must return true
   ```

### 12.5 HashiCorp Vault Migration Steps

**Prerequisites**: Vault cluster accessible from the app container, AppRole or token auth configured.

1. **Enable KV v2 secrets engine**:
   ```bash
   vault secrets enable -path=arkhe kv-v2
   ```

2. **Store secrets**:
   ```bash
   vault kv put arkhe/prod/api-key-pepper value="<32+ char secret>"
   vault kv put arkhe/prod/admin/token-signing-secret value="<32+ char secret>"
   vault kv put arkhe/prod/admin/password-hash value="<hash>"
   vault kv put arkhe/prod/admin/pepper value="<32+ char secret>"
   vault kv put arkhe/prod/admin/mfa-hash value="<hash>"
   vault kv put arkhe/prod/webhook/encryption-key value="<32+ char secret>"
   vault kv put arkhe/prod/audit/signing-secret value="<32+ char secret>"
   vault kv put arkhe/prod/escrow/otp-pepper value="<32+ char secret>"
   vault kv put arkhe/prod/ops/internal-api-key value="<24+ char secret>"
   ```

3. **Update `.env.production`**:
   ```bash
   SECRETS_PROVIDER=vault
   VAULT_ADDR=https://vault.internal.example.com:8200
   VAULT_TOKEN=<vault-token-or-approle-config>
   ALLOW_LOCAL_SECRETS_IN_PRODUCTION=false
   ```

4. **Deploy and verify** (same zero-downtime procedure as KMS).

### 12.6 Secrets Rotation Procedure (Post-Migration)

Once on KMS or Vault, rotation becomes a provider-level operation:

**AWS KMS**:
```bash
# Automatic key rotation (enable in AWS Console or CLI)
aws kms enable-key-rotation --key-id alias/arkhe-core-secrets
# Re-encrypt secrets with new key version
```

**HashiCorp Vault**:
```bash
# Write new secret version
vault kv put arkhe/prod/api-key-pepper value="<new-secret>"
# App reads latest version on next restart
```

For secrets that invalidate existing data on rotation (`API_KEY_PEPPER`, `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY`), schedule a maintenance window and notify partners 72h in advance.

### 12.7 Rollback Plan

If KMS/Vault is unreachable after migration:

```bash
# 1. Revert .env.production to local provider
SECRETS_PROVIDER=local
ALLOW_LOCAL_SECRETS_IN_PRODUCTION=true
# Restore all <SECRET_NAME>=<value> entries

# 2. Restart app
docker compose -f docker-compose.prod.yml restart app

# 3. Verify health
curl -s https://arkhe.example.com/api/v1/ops/health/ready
```

The local provider fallback works as long as the secret values haven't changed. If secrets were rotated in KMS/Vault, use the rotated values in the `.env` file for the rollback.

---

## 13. Testes de Carga

### 13.1 Como Executar

O script `scripts/load-test.sh` executa 6 cenarios progressivos contra a API:

```bash
# Teste completo (todos os 6 cenarios)
./scripts/load-test.sh http://localhost:3000 "ark_api_key_abc123..."

# Apenas um cenario especifico
./scripts/load-test.sh --scenario 2 http://localhost:3000 "ark_api_key_abc123..."

# Com duracao personalizada
DURATION=120 ./scripts/load-test.sh http://localhost:3000 "ark_api_key_abc123..."
```

**Parametros posicionais:**

| # | Nome | Obrigatorio | Descricao |
|---|------|-------------|-----------|
| 1 | `BASE_URL` | Sim | URL base da API (default: `http://localhost:3000`) |
| 2 | `API_KEY` | Sim | API key de parceiro para endpoints autenticados |
| 3 | `PARTNER_ID` | Nao | UUID do parceiro (auto-detectado se omitido) |
| 4 | `WEBHOOK_SECRET` | Nao | Segredo HMAC do provider sandbox PSP |

**Variaveis de ambiente:**

| Variavel | Default | Descricao |
|----------|---------|-----------|
| `DURATION` | — | Duracao personalizada por cenario (segundos) |
| `CONNECTIONS` | — | Conexoes simultaneas (override global) |
| `OPS_INTERNAL_API_KEY` | — | Chave para endpoints de operacoes internas |
| `SANDBOX_PARTNER_ID` | — | Partner ID usado nos webhooks do sandbox |

**Pre-requisitos:**

- `autocannon` disponivel (instalado globalmente ou via `npx`)
- Node.js 18+
- `curl`
- API acessivel no `BASE_URL`

### 13.2 Cenarios

| # | Cenario | Conexoes | Duracao | Descricao |
|---|---------|----------|---------|-----------|
| 1 | Baseline — Health Check | 10 | 30s | `GET /api/v1/ops/health/live` e `/ready` |
| 2 | Criacao de Escrows | 20 | 60s | `POST /api/v1/escrows` com `Idempotency-Key` variavel |
| 3 | Leitura Concorrente | 30 | 45s | `GET /api/v1/escrows` (listagem + detalhe) |
| 4 | Rajada de Webhooks PSP | 15 | 45s | `POST /api/v1/webhooks/providers/sandbox` com HMAC |
| 5 | Transicoes + Libertacao | 10 | 60s | `mark-dispatched` + `request-release` |
| 6 | Carga Sustentada | 10 (x3) | 30min | Cenarios 2+4+5 em loop com recolha de metricas |

### 13.3 Thresholds Aceitaveis

| Cenario | Metrica | Limite |
|---------|---------|--------|
| Health (S1) | Latencia media | < 50ms |
| Health (S1) | Taxa de erro | 0% |
| Criacao de escrows (S2) | p95 | < 1s |
| Criacao de escrows (S2) | Taxa de erro | < 1% |
| Leitura (S3) | p95 | < 500ms |
| Webhooks (S4) | p95 | < 1s |
| Transicoes (S5) | p95 | < 2s |
| Carga sustentada (S6) | Backlog outbox | Estavel ou decrescente |
| Carga sustentada (S6) | Workers | Sem falhas no heartbeat |

### 13.4 Interpretacao dos Resultados

O relatorio e salvo em `load-test-results/<timestamp>/summary.txt` e inclui:

- **Tabela de latencias** por cenario: media, p95, p99, throughput, total de requests, taxa de erro
- **Backlog do outbox** antes e depois do cenario 6
- **Status dos workers** (heartbeat) via readiness probe
- **Analise automatica** com alerts quando thresholds sao excedidos

**Ficheiros detalhados:**

| Ficheiro | Conteudo |
|----------|----------|
| `s1_summary.json` a `s5_summary.json` | Metricas agregadas de cada cenario |
| `s2_requests.har` | Payloads variados usados no cenario 2 |
| `s4_requests.har` | Payloads de webhook com assinatura HMAC |
| `s5_requests.har` | Payloads de transicoes |
| `s6_aggregate.json` | Metricas agregadas de todos os loops do cenario 6 |
| `s6_loops/*.json` | Resultados individuais de cada loop |
| `s6_state.txt` | Evolucao do backlog ao longo do cenario 6 |

### 13.5 Procedimento em Caso de Degradacao

Se o teste de carga revelar degradacao (p95 acima dos thresholds, backlog a crescer, ou workers com falhas):

1. **Diagnostico inicial:**
   ```bash
   # Verificar uso de conexoes PostgreSQL
   docker compose -f docker-compose.prod.yml exec postgres psql -U arkhe -c "SELECT count(*) FROM pg_stat_activity;"

   # Verificar uso de CPU/memoria
   docker stats --no-stream

   # Verificar logs de erro
   docker compose -f docker-compose.prod.yml logs app | grep -i "error\|timeout\|fail"
   ```

2. **Acoes corretivas (por ordem de impacto):**
   - Aumentar pool de conexoes PostgreSQL (`DATABASE_URL` com `connection_limit=20`)
   - Aumentar batch size dos workers (`OUTBOX_WORKER_BATCH_SIZE=100`, `INBOX_RETRY_BATCH_SIZE=100`)
   - Aumentar concorrencia dos workers (`OUTBOX_WORKER_CONCURRENCY=10`)
   - Verificar Redis (latencia, memoria) — rate limiting pode estar a causar throttling
   - Escalar horizontalmente (mais replicas do servico `app`)
   - Rever indices da base de dados para queries lentas

3. **Pos-correcao:**
   - Re-executar o cenario problematico com `--scenario <N>`
   - Confirmar que as metricas voltaram aos thresholds aceitaveis
   - Registar a alteracao no changelog operacional

---

## 14. Onboarding de Parceiro Piloto

### 14.1 Visão Geral

O onboarding de um parceiro piloto no ambiente staging segue um processo padronizado e repetível, documentado nesta secção. O script automatizado `scripts/onboard-pilot-partner.sh` executa todos os passos descritos abaixo.

**Pré-requisitos:**
- Arkhe Core em execução (ambiente staging ou localhost:3000)
- `.env.pilot` aplicado com segredos válidos (ver Secção 2)
- `curl`, `jq` e `openssl` instalados no servidor
- Credenciais admin configuradas (default: `admin` / `admin123`)

**Output do processo:**

| Artefacto | Descrição |
|-----------|-----------|
| `docs/partners/pilot-access.md` | Ficheiro de acesso pronto a enviar ao parceiro |
| Partner ID (UUID v4) | Identificador único do tenant |
| API Key (prefixed) | Chave de autenticação para API calls |
| Webhook Secret (hex, 64 chars) | Segredo para validação de assinaturas HMAC |
| Escrows de exemplo (2-3) | Dados de demonstração em diferentes estados |

### 14.2 Configuração Inicial do Ambiente

Antes de onboard qualquer parceiro, o ambiente staging deve estar configurado:

```bash
# 1. Copiar configuração do piloto
cp .env.pilot .env

# 2. Gerar segredos (se ainda não feitos)
API_KEY_PEPPER=$(openssl rand -hex 48)
ADMIN_AUTH_PEPPER=$(openssl rand -hex 48)
ADMIN_AUTH_TOKEN_SECRET=$(openssl rand -hex 48)
OPS_INTERNAL_API_KEY=$(openssl rand -hex 32)
PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY=$(openssl rand -hex 32)

# 3. Gerar hash da password admin
# O Arkhe usa SHA-256 com pepper: createHash('sha256').update(pepper + ':' + password).digest('hex')
ADMIN_PASSWORD_HASH=$(node -e "
  const { createHash } = require('crypto');
  const pepper = '$ADMIN_AUTH_PEPPER';
  console.log(createHash('sha256').update(pepper + ':admin123').digest('hex'));
")

# 4. Atualizar .env com os valores gerados (editar manualmente ou usar sed)

# 5. Aplicar migrações
npx prisma migrate deploy

# 6. Iniciar servidor
npm run start:prod
# ou: docker compose -f docker-compose.staging.yml up -d
```

**Workers essenciais para o piloto** (devem estar como `true` no `.env`):

| Worker | Função | Obrigatório |
|--------|--------|-------------|
| `OUTBOX_WORKER_ENABLED` | Dispatch de eventos para webhooks do parceiro | Sim |
| `INBOX_RETRY_WORKER_ENABLED` | Reprocessamento de eventos de PSP com falha | Sim |
| `WEBHOOK_DISPATCHER_WORKER_ENABLED` | Dispatcher dedicado de webhooks | Sim |
| `ESCROW_INSPECTION_WORKER_ENABLED` | Auto-release após janela de inspeção | Sim |
| `DEPOSIT_EXPIRATION_WORKER_ENABLED` | Expiração de escrows PENDING_DEPOSIT | Sim |

**Workers não essenciais** (devem estar como `false` no piloto):

| Worker | Razão |
|--------|-------|
| `RECONCILIATION_WORKER_ENABLED` | Apenas necessário com PSP real |
| `LEDGER_INTEGRITY_WORKER_ENABLED` | Pode ser ativado na fase seguinte |
| `OPS_ALERT_WORKER_ENABLED` | Sem Slack/PagerDuty configurado |
| `AUDIT_EXPORT_AUTO_ENABLED` | Export manual é suficiente no piloto |
| `ESCROW_AUTO_RELEASE_WORKER_ENABLED` | Releases manuais são preferíveis no piloto |
| `PAYMENT_INSTRUCTION_RECONCILIATION_WORKER_ENABLED` | Apenas necessário com PSP real |

### 14.3 Script Automatizado

O script `scripts/onboard-pilot-partner.sh` executa o onboarding completo:

```bash
# Uso básico (valores default)
./scripts/onboard-pilot-partner.sh

# Com parâmetros personalizados
BASE_URL=http://localhost:3000 \
./scripts/onboard-pilot-partner.sh \
  --partner-name "Parceiro Exemplo" \
  --partner-email "parceiro@exemplo.com" \
  --business-name "Empresa Exemplo Lda"

# Especificar ficheiro .env diferente
./scripts/onboard-pilot-partner.sh --env-file .env.staging
```

**O que o script faz:**

1. Verifica que o servidor está a responder (`GET /api/v1/ops/health/live`)
2. Faz login como admin e obtém token de sessão
3. Cria o parceiro via `POST /api/v1/admin/partners`
4. Gera API Key via `POST /api/v1/admin/partners/:id/api-keys`
5. Gera Webhook Secret aleatório (64 chars hex)
6. Cria escrow de exemplo em PENDING_DEPOSIT
7. Cria segundo escrow e simula depósito via sandbox PSP (fica em FUNDS_SECURED)
8. Gera ficheiro `docs/partners/pilot-access.md` com todas as credenciais

### 14.4 Processo Manual (passo a passo)

Se for necessário fazer o onboarding manualmente (ex.: debug), segue estes passos:

#### Passo 1: Login como admin

```bash
ADMIN_PASSWORD="admin123"

LOGIN=$(curl -s -X POST http://localhost:3000/api/v1/admin/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"admin\",\"password\":\"${ADMIN_PASSWORD}\"}")

ADMIN_TOKEN=$(echo "$LOGIN" | jq -r '.accessToken')

if [[ -z "$ADMIN_TOKEN" ]]; then
  echo "Falha no login: $LOGIN"
  exit 1
fi
```

#### Passo 2: Criar o parceiro

```bash
PARTNER_RESPONSE=$(curl -s -X POST http://localhost:3000/api/v1/admin/partners \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -d '{
    "name": "Parceiro Piloto",
    "email": "piloto@exemplo.com",
    "businessName": "Empresa Piloto Lda",
    "allowlist": ["0.0.0.0/0"],
    "requestSignatureRequired": true
  }')

PARTNER_ID=$(echo "$PARTNER_RESPONSE" | jq -r '.id')
echo "Partner ID: $PARTNER_ID"
```

**Parâmetros do parceiro:**

| Campo | Descrição | Sugestão para piloto |
|-------|-----------|----------------------|
| `name` | Nome do parceiro | "Parceiro Piloto" |
| `email` | Email de contacto | Email real do parceiro |
| `businessName` | Nome da empresa | Razão social |
| `allowlist` | IPs permitidos | `["0.0.0.0/0"]` para piloto |
| `requestSignatureRequired` | Exige assinatura HMAC nos requests? | `true` para testar segurança |

#### Passo 3: Gerar API Key

```bash
API_KEY_RESPONSE=$(curl -s -X POST \
  "http://localhost:3000/api/v1/admin/partners/${PARTNER_ID}/api-keys" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -d '{
    "name": "Chave de integração piloto",
    "scopes": ["escrows:create", "escrows:read", "escrow:write", "webhooks:receive"],
    "expiresAt": null
  }')

API_KEY=$(echo "$API_KEY_RESPONSE" | jq -r '.apiKey')
echo "API Key: $API_KEY"

# ⚠️ GUARDAR IMEDIATAMENTE — não recuperável depois
```

**Scopes disponíveis:**

| Scope | Permissão |
|-------|-----------|
| `escrows:create` | Criar novos escrows |
| `escrows:read` | Listar e consultar escrows |
| `escrow:write` | Alterar estado do escrow |
| `webhooks:receive` | Receber webhooks |

#### Passo 4: Gerar Webhook Secret

```bash
WEBHOOK_SECRET=$(openssl rand -hex 32)
echo "Webhook Secret: $WEBHOOK_SECRET"
```

#### Passo 5: Criar escrows de exemplo

**Escrow 1 — PENDING_DEPOSIT:**

```bash
curl -X POST http://localhost:3000/api/v1/escrows \
  -H "Content-Type: application/json" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" \
  -H "Idempotency-Key: seed-001" \
  -d '{
    "amountMinor": "1500000",
    "currency": "AOA",
    "buyerReference": "buyer_demo",
    "sellerReference": "seller_demo",
    "description": "Escrow de demonstração — aguardando depósito",
    "externalReference": "demo_order_001",
    "metadata": { "demo": true }
  }'
```

**Escrow 2 — FUNDS_SECURED** (com simulação de depósito):

```bash
# 1. Criar escrow
ESCROW2=$(curl -s -X POST http://localhost:3000/api/v1/escrows \
  -H "Content-Type: application/json" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" \
  -H "Idempotency-Key: seed-002" \
  -d '{
    "amountMinor": "2500000",
    "currency": "AOA",
    "buyerReference": "buyer_demo",
    "sellerReference": "seller_demo",
    "description": "Escrow de demonstração — fundos seguros",
    "externalReference": "demo_order_002",
    "metadata": { "demo": true }
  }')

ESCROW2_ID=$(echo "$ESCROW2" | jq -r '.id')

# 2. Simular depósito via sandbox PSP
SANDBOX_SECRET="${WEBHOOK_PROVIDER_SANDBOX_PSP_SECRET:-sandbox_webhook_secret}"
TIMESTAMP=$(date +%s)
PAYLOAD="{\"providerEventId\":\"dep_sim_001\",\"providerReference\":\"PSP_SIM_001\",\"escrowId\":\"${ESCROW2_ID}\",\"amountMinor\":\"2500000\",\"currency\":\"AOA\"}"
SIGNING_STRING="${TIMESTAMP}.${PAYLOAD}"
SIGNATURE=$(printf '%s' "$SIGNING_STRING" | openssl dgst -sha256 -hmac "$SANDBOX_SECRET" -hex | awk '{print $2}')

curl -X POST http://localhost:3000/api/v1/webhooks/providers/sandbox \
  -H "Content-Type: application/json" \
  -H "x-provider-timestamp: ${TIMESTAMP}" \
  -H "x-provider-signature: v1=${SIGNATURE}" \
  -d "$PAYLOAD"

# Verificar estado
curl -s http://localhost:3000/api/v1/escrows/${ESCROW2_ID} \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" | jq '.status'
# Esperado: "FUNDS_SECURED"
```

### 14.5 Gerar Pacote de Acesso

O ficheiro `docs/partners/pilot-access.md` é gerado automaticamente pelo script de onboarding. Deve ser personalizado com:
- Nome do parceiro e data
- Partner ID, API Key e Webhook Secret reais
- IDs dos escrows de exemplo
- URL base do ambiente (IP ou domínio real)

**Canais de entrega seguros:**

| Canal | Segurança | Recomendado para |
|-------|-----------|------------------|
| Entrega presencial | Máxima | Webhook Secret |
| Slack DM (canal encriptado) | Alta | API Key |
| Link expirável (ex.: Pastebin encriptado) | Média | Credenciais completas |
| Email encriptado (PGP) | Alta | Documentação (sem secrets) |

**NUNCA enviar credenciais em plaintext por email ou Slack público.**

### 14.6 Isolamento do Tenant

Cada parceiro é completamente isolado:
- **Dados:** Escrows, payment instructions e ledger entries filtrados por `partner_id`
- **Rate limiting:** Contador próprio baseado no `x-partner-id`
- **Webhooks:** Eventos nunca enviados para endpoints de outro parceiro
- **API Keys:** Scoped por parceiro
- **Audit:** Todas as operações registadas com o `partner_id`

### 14.7 Revogação de Acesso

#### Revogar API Key

```bash
# Listar API keys do parceiro
curl -s "http://localhost:3000/api/v1/admin/partners/${PARTNER_ID}/api-keys" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}"

# Revogar key específica
curl -s -X POST \
  "http://localhost:3000/api/v1/admin/partners/${PARTNER_ID}/revoke-key" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -d '{
    "keyId": "<KEY_ID>",
    "reason": "Fim do piloto"
  }'
```

#### Suspender Parceiro

```bash
# Suspender (impede novos escrows, mantém dados)
curl -s -X PATCH "http://localhost:3000/api/v1/admin/partners/${PARTNER_ID}" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -d '{"status": "SUSPENDED"}'

# Desativar completamente
curl -s -X PATCH "http://localhost:3000/api/v1/admin/partners/${PARTNER_ID}" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -d '{"status": "DISABLED"}'
```

### 14.8 Segurança de Credenciais

| Prática | Descrição |
|---------|-----------|
| Geração de API Key | Endpoint de admin; chave hasheada com pepper antes de armazenar |
| Armazenamento de Webhook Secret | Cifrado em repouso com `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY` |
| Rotação de secrets | `openssl rand -hex 32`; notificar parceiro com 72h de antecedência |
| Registo de operações | Todas as operações administrativas são auditadas |
| Rate limiting | 100 requests/min por parceiro no piloto (configurável) |

### 14.9 Resolução de Problemas Comuns

| Problema | Causa Provável | Solução |
|----------|---------------|---------|
| `401 Unauthorized` no login admin | Password hash incorreta no `.env` | Regenerar hash com a pepper correta |
| `403 Forbidden` ao criar escrow | API key sem permissões | Verificar scopes da API key |
| Webhook não entregue | Endpoint do parceiro inacessível | Verificar firewall e URL do webhook |
| Escrow não avança de PENDING_DEPOSIT | Worker de depósito desligado | Verificar `DEPOSIT_EXPIRATION_WORKER_ENABLED` |
| Sandbox PSP não responde | Webhook secret incorreto | Verificar `WEBHOOK_PROVIDER_SANDBOX_PSP_SECRET` |
| Erro `PARTNER_NOT_FOUND` | Partner ID incorreto | Verificar UUID do parceiro |

### 14.10 Lista de Verificação Pós-Onboarding

Antes de entregar o acesso ao parceiro, confirmar:

- [ ] Servidor staging responde a `GET /api/v1/ops/health/live`
- [ ] Readiness check passa com `x-internal-api-key`
- [ ] Login admin funciona com as credenciais configuradas
- [ ] Parceiro foi criado e aparece na lista de partners
- [ ] API Key foi gerada e testada (criar um escrow)
- [ ] Webhook Secret gerado e documentado
- [ ] Escrows de exemplo criados e visíveis para o parceiro
- [ ] Ficheiro `docs/partners/pilot-access.md` gerado e completo
- [ ] Credenciais entregues ao parceiro por canal seguro
- [ ] Workers essenciais ativos (outbox, inbox, webhook dispatcher)
- [ ] Rate limiting configurado (100 req/min para piloto)
