#!/usr/bin/env bash
set -euo pipefail

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env.production}"

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T app npx prisma migrate deploy
