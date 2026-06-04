#!/usr/bin/env bash
set -euo pipefail

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env.production}"
BACKUP_FILE="${1:-}"
FORCE="${2:-}"

if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Uso: $0 <backup.sql> [--force]" >&2
  exit 1
fi

if [[ "$FORCE" != "--force" ]]; then
  read -r -p "Isso vai sobrescrever o banco atual. Continuar? (yes/no) " ANSWER
  if [[ "$ANSWER" != "yes" ]]; then
    echo "Restore cancelado." >&2
    exit 1
  fi
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  psql -U "${POSTGRES_USER:-arkhe}" -d "${POSTGRES_DB:-arkhe_core}" < "$BACKUP_FILE"
