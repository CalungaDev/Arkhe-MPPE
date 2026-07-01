#!/usr/bin/env bash
# =============================================================================
# Arkhe Core — Baseline existing database after migration squash
# =============================================================================
# Use este script APENAS em bases de dados que ja tinham TODAS as migracoes
# antigas aplicadas antes do squash. Ele marca a baseline como aplicada para
# que o Prisma continue a funcionar sem tentar reaplicar o esquema.
#
# Uso:
#   ./scripts/baseline-existing-db.sh
#
# Para novas bases de dados, simplesmente usa:
#   npx prisma migrate deploy
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."

BASELINE="20260627120000_squashed_init"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
NC='\033[0m'

echo ""
echo -e "${YELLOW}=== Arkhe Core — Baseline de base de dados existente ===${NC}"
echo ""
echo -e "  Este script marca a migracao baseline '${BASELINE}' como"
echo -e "  ja aplicada. Usa apenas se TODAS as migracoes antigas ja"
echo -e "  estavam aplicadas antes do squash."
echo ""

read -rp "  Continuar? [y/N] " ANSWER
if [[ ! "$ANSWER" =~ ^[Yy] ]]; then
  echo -e "  ${YELLOW}Abortado.${NC}"
  exit 0
fi

echo ""
echo -e "  A marcar baseline '${BASELINE}' como aplicada..."

npx prisma migrate resolve --applied "$BASELINE"

echo ""
echo -e "  ${GREEN}Baseline marcada com sucesso.${NC}"
echo -e "  A base de dados existente esta pronta para migracoes futuras."
echo ""
