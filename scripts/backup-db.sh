#!/usr/bin/env bash
set -euo pipefail

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env.production}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${1:-$BACKUP_DIR/arkhe-core-$TIMESTAMP.sql}"

mkdir -p "$(dirname "$BACKUP_FILE")"

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-arkhe}" -d "${POSTGRES_DB:-arkhe_core}" --format=plain --no-owner --no-privileges > "$BACKUP_FILE"

echo "$BACKUP_FILE"
