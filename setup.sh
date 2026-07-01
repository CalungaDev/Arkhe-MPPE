#!/usr/bin/env bash
# =============================================================================
# Arkhe Core Setup — Linux
# =============================================================================
# Configura um ambiente de desenvolvimento (ou producao) completo.
#
# Uso: ./setup.sh [flags]
#
# Flags:
#   --no-pause      Executa sem pausas interativas (para CI/automacao).
#   --skip-deps     Salta npm install.
#   --skip-migrate  Salta migracoes de base de dados.
#   --prod          Modo producao: npm run start:prod, migrate deploy, sem db push.
# =============================================================================

set -euo pipefail

NO_PAUSE=false
SKIP_DEPS=false
SKIP_MIGRATE=false
PROD_MODE=false

for arg in "$@"; do
  case "$arg" in
    --no-pause)     NO_PAUSE=true ;;
    --skip-deps)    SKIP_DEPS=true ;;
    --skip-migrate) SKIP_MIGRATE=true ;;
    --prod)         PROD_MODE=true ;;
  esac
done

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[0;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# ── NVM ──────────────────────────────────────────────────────────────
export NVM_DIR="$HOME/.nvm"
if [[ -s "$NVM_DIR/nvm.sh" ]]; then
  . "$NVM_DIR/nvm.sh"
  nvm use 20 2>/dev/null || true
fi

TIMESTAMP=$(date -u +%Y%m%dT%H%M%SZ)
LOG_FILE="setup-${TIMESTAMP}.log"
PORT="${PORT:-3000}"
HEALTH_URL="http://localhost:${PORT}/api/v1/ops/health/live"

# ── Logging ──────────────────────────────────────────────────────────
exec > >(tee -a "$LOG_FILE") 2>&1

trap 'echo ""; echo -e "${YELLOW}Setup interrompido. Log em: ${BOLD}${LOG_FILE}${NC}"; exit 130' INT TERM

section()    { echo ""; echo -e "${CYAN}==>${NC} ${BOLD}$*${NC}"; }
subsection() { echo ""; echo -e "    ${CYAN}──${NC} $*"; }
p_ok()       { echo -e "    ${GREEN}[OK]${NC}  $1"; }
p_err()      { echo -e "    ${RED}[ERRO]${NC} $1"; }
p_warn()     { echo -e "    ${YELLOW}[...]${NC} $1"; }
p_bold()     { echo -e "    ${BOLD}$*${NC}"; }

abort() { p_err "$1"; [[ "$NO_PAUSE" != "true" ]] && read -rp "    Pressiona Enter para sair..." _; exit 1; }

hr() { echo ""; echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"; }

# ── Parsing .env ─────────────────────────────────────────────────────
env_get() {
  local key="$1" file="${2:-.env}"
  grep -E "^[[:space:]]*${key}=" "$file" 2>/dev/null | head -1 \
    | sed -E 's/^[[:space:]]*[^=]*=[[:space:]]*//; s/^"//; s/"$//; s/^'\''//; s/'\''$//'
}

parse_db_url() {
  local url="$1" tmp
  tmp="${url#postgresql://}"; DB_USER="${tmp%%:*}"; tmp="${tmp#*:}"
  DB_PASS="${tmp%%@*}"; tmp="${tmp#*@}"; DB_HOST="${tmp%%:*}"
  tmp="${tmp#*:}"; DB_PORT="${tmp%%/*}"; DB_NAME="${tmp#*/}"; DB_NAME="${DB_NAME%%\?*}"
}

# ── Service starter ──────────────────────────────────────────────────
ensure_service() {
  local name="$1" check_cmd="$2"; shift 2
  if eval "$check_cmd" 2>/dev/null; then p_ok "$name ja esta a correr."; return 0; fi
  p_warn "$name nao responde. A iniciar..."
  local method raw label
  for raw in "$@"; do
    method="${raw%%:*}"; label="${raw#*:}"; [[ "$label" == "$method" ]] && label="$method"
    p_warn "  Tentando: $label..."
    case "$method" in
      sys)
        systemctl start postgresql 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        systemctl start postgresql@16-main 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        ;;
      sysuser)
        systemctl --user start postgresql 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        systemctl --user start redis-server 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        ;;
      sudoctl)
        command -v sudo &>/dev/null || continue
        sudo -n systemctl start postgresql 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        sudo -n systemctl start postgresql@16-main 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        sudo -n systemctl start redis-server 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        ;;
      pgcluster)
        command -v pg_ctlcluster &>/dev/null || continue
        pg_ctlcluster 16 main start 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        ;;
      pgctl)
        local pgbin="/usr/lib/postgresql/16/bin/pg_ctl"
        [[ -x "$pgbin" ]] || continue
        "$pgbin" -D /var/lib/postgresql/16/main -l /var/log/postgresql/postgresql-16-main.log start 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        ;;
      service)
        service postgresql start 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        service redis-server start 2>/dev/null && sleep 2 && eval "$check_cmd" 2>/dev/null && return 0
        ;;
      redisdirect)
        command -v redis-server &>/dev/null || continue
        redis-server --daemonize yes 2>/dev/null && sleep 1 && eval "$check_cmd" 2>/dev/null && return 0
        ;;
    esac
  done
  return 1
}

# ── DB helpers ───────────────────────────────────────────────────────
ensure_database_exists() {
  subsection "Base de dados '${DB_NAME}'"
  if PGPASSWORD="${DB_PASS}" psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -lqt 2>/dev/null | cut -d \| -f 1 | grep -qw "${DB_NAME}"; then
    p_ok "Base de dados '${DB_NAME}' ja existe."; return 0
  fi
  p_warn "Base de dados '${DB_NAME}' nao existe. A criar..."
  if command -v createdb &>/dev/null; then
    PGPASSWORD="${DB_PASS}" createdb -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" "${DB_NAME}" 2>&1 && { p_ok "Criada com createdb."; return 0; }
  fi
  PGPASSWORD="${DB_PASS}" psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d postgres -c "CREATE DATABASE \"${DB_NAME}\";" 2>&1 && { p_ok "Criada via psql."; return 0; }
  if command -v sudo &>/dev/null; then
    p_warn "A tentar sudo -u postgres createdb..."
    sudo -u postgres createdb "${DB_NAME}" 2>&1 && { p_ok "Criada via sudo."; return 0; }
  fi
  p_err "Nao foi possivel criar '${DB_NAME}'."
  p_warn "Manual: sudo -u postgres createdb ${DB_NAME}"
  return 1
}

test_db_connection() {
  subsection "Teste de conexao PostgreSQL"
  local result
  result=$(PGPASSWORD="${DB_PASS}" psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -c "SELECT 1 AS conectividade;" 2>&1) || true
  if echo "$result" | grep -q "conectividade"; then p_ok "Conexao estabelecida."; return 0; fi

  p_err "Falha na conexao:"
  echo "$result" | head -5 | while read -r line; do echo -e "    ${RED}│${NC} $line"; done

  if echo "$result" | grep -qi "peer\|ident"; then
    echo ""; p_warn "PostgreSQL usa autenticacao 'peer', mas DATABASE_URL espera senha."
    p_warn "Edita pg_hba.conf: sudo nano /etc/postgresql/*/main/pg_hba.conf"
    p_warn "Altera 'peer' para 'md5' ou 'scram-sha-256' nas linhas 'local'."
    p_warn "Depois: sudo systemctl restart postgresql"
  elif echo "$result" | grep -qi "password"; then
    p_warn "Erro de autenticacao — verifica user/pass no DATABASE_URL."
  elif echo "$result" | grep -qi "does not exist"; then
    ensure_database_exists || return 1; test_db_connection; return $?
  fi
  [[ "$NO_PAUSE" != "true" ]] && { echo ""; read -rp "    Continuar? [s/N] " a; [[ "$a" =~ ^[Ss] ]] || return 1; }
  return 1
}

# ── Prisma ───────────────────────────────────────────────────────────
run_prisma() {
  section "Prisma"
  p_warn "A gerar Prisma client..."
  local out rc; out=$(npx prisma generate 2>&1) && rc=$? || rc=$?
  if [[ $rc -eq 0 ]]; then p_ok "Prisma client gerado."; else
    p_err "Erro ao gerar Prisma client:"; echo "$out" | tail -10 | while read -r l; do echo -e "    ${RED}│${NC} $l"; done
    abort "Prisma generate falhou."
  fi

  section "Migracoes"
  if $SKIP_MIGRATE; then p_warn "Saltadas (--skip-migrate)."; return 0; fi

  local mcount=0
  [[ -d prisma/migrations ]] && mcount=$(find prisma/migrations -maxdepth 1 -type d ! -name migrations 2>/dev/null | wc -l)

  if [[ $mcount -eq 0 ]]; then
    p_warn "Sem historico. A criar migracao inicial..."
    if [[ "$NO_PAUSE" != "true" ]]; then read -rp "    Aplicar? [Y/n] " a; [[ "$a" =~ ^[Nn] ]] && { p_warn "Saltada."; return 0; }; fi
    out=$(npx prisma migrate dev --name init 2>&1) && rc=$? || rc=$?
    if [[ $rc -eq 0 ]]; then p_ok "Migracao inicial aplicada."; else
      p_err "Falha:"; echo "$out" | tail -20 | while read -r l; do echo -e "    ${RED}│${NC} $l"; done
      p_warn "1. Verifica conexao com a BD."; p_warn "2. Confirma que a BD existe."
      p_warn "3. Manual: npx prisma migrate dev --name init"; abort "Migracoes falharam."
    fi
  else
    p_warn "Encontradas ${mcount} migracoes."
    if $PROD_MODE; then
      out=$(npx prisma migrate deploy 2>&1) && rc=$? || rc=$?
      [[ $rc -eq 0 ]] && p_ok "Migracoes aplicadas (deploy)." || { p_err "Falha:"; echo "$out" | tail -10; abort "migrate deploy."; }
    else
      local choice="1"
      if [[ "$NO_PAUSE" != "true" ]]; then
        echo ""; p_bold "Estrategia:"; echo "      1) migrate deploy (aplica existentes)"; echo "      2) db push (sync direto)"; echo "      3) Saltar"
        read -rp "    Opcao [1]: " choice; choice="${choice:-1}"
      fi
      case "$choice" in
        2) p_warn "db push..."; npx prisma db push 2>&1 && p_ok "db push OK." || abort "db push falhou." ;;
        3) p_warn "Saltadas." ;;
        *) p_warn "migrate deploy..."; npx prisma migrate deploy 2>&1 && p_ok "deploy OK." || abort "deploy falhou." ;;
      esac
    fi
  fi
}

# ── Health check ─────────────────────────────────────────────────────
wait_for_health() {
  local pid="$1" url="$2" max="${3:-15}"
  p_warn "Aguardar health check: ${url}"
  local i=0
  while [[ $i -lt $max ]]; do
    if curl -sf "$url" >/dev/null 2>&1; then p_ok "Servidor respondeu (HTTP 200)"; return 0; fi
    sleep 2; i=$((i+1))
    printf "\r    ${YELLOW}[%2d/%2d]${NC} A aguardar..." "$i" "$max"
  done
  echo ""
  p_err "Servidor nao respondeu apos ${max} tentativas."
  p_warn "Consulta: docker compose logs app | tail -50"
  return 1
}

# ═══════════════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════════════

hr
section "Arkhe Core Setup"
hr

echo "Flags: no-pause=${NO_PAUSE} skip-deps=${SKIP_DEPS} skip-migrate=${SKIP_MIGRATE} prod=${PROD_MODE}"
echo "Log:    ${LOG_FILE}"
echo ""

# ── 1. Node.js ───────────────────────────────────────────────────────
section "Node.js"
command -v node &>/dev/null || abort "Node.js nao detectado. Instala: curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs"
p_ok "Node.js $(node -v)"

# ── 2. PostgreSQL ────────────────────────────────────────────────────
section "PostgreSQL"
command -v psql &>/dev/null || abort "PostgreSQL nao detectado (psql ausente). Instala: sudo apt install -y postgresql postgresql-client"
if ensure_service "PostgreSQL" "pg_isready -q" \
    "pgcluster:pg_ctlcluster 16 main" "pgctl:pg_ctl directo" "sys:systemctl start" \
    "sysuser:systemctl --user" "sudoctl:sudo systemctl" "service:service postgresql"; then true; else
  echo ""; p_warn "Nao foi possivel iniciar PostgreSQL."
  p_warn "Manual: sudo systemctl start postgresql && ./setup.sh --skip-deps"
  abort "PostgreSQL nao disponivel."
fi

# ── 3. Redis ─────────────────────────────────────────────────────────
section "Redis"
command -v redis-cli &>/dev/null || abort "Redis nao detectado (redis-cli ausente). Instala: sudo apt install -y redis-server"
if ensure_service "Redis" "redis-cli ping" \
    "sys:systemctl start redis" "sysuser:systemctl --user redis" "sudoctl:sudo systemctl redis" \
    "redisdirect:redis-server --daemonize" "service:service redis-server"; then true; else
  echo ""; p_warn "Nao foi possivel iniciar Redis."
  p_warn "Manual: sudo systemctl start redis-server && ./setup.sh --skip-deps"
  abort "Redis nao disponivel."
fi

# Testar Redis com senha se configurada
set -a; source .env 2>/dev/null || true; set +a
if [[ -n "${REDIS_PASSWORD:-}" ]]; then
  if redis-cli -a "$REDIS_PASSWORD" ping 2>/dev/null | grep -q PONG; then
    p_ok "Redis autenticado (REDIS_PASSWORD)."
  else
    p_err "Redis nao aceitou REDIS_PASSWORD. Verifica .env."
  fi
fi

# ── 4. .env + DATABASE_URL ──────────────────────────────────────────
section "Configuracao"
[[ -f ".env" ]] || { [[ -f ".env.example" ]] && cp .env.example .env && p_ok ".env criado de .env.example" && p_warn "Edita .env e volta a correr." && exit 0 || abort ".env.example nao encontrado."; }
p_ok ".env existe."
set -a; source .env; set +a
[[ -z "${DATABASE_URL:-}" ]] && abort "DATABASE_URL nao definida no .env."
[[ "$DATABASE_URL" =~ ^postgresql:// ]] || abort "DATABASE_URL invalida: deve comecar com postgresql://"
p_ok "DATABASE_URL valida."
parse_db_url "$DATABASE_URL"
p_bold "BD: ${DB_NAME} em ${DB_HOST}:${DB_PORT} (user: ${DB_USER})"

# ── 5. Criar BD + testar conexao ────────────────────────────────────
ensure_database_exists
test_db_connection || p_warn "Conexao com BD com problemas. O Prisma pode falhar."

# ── 6. Dependencias ─────────────────────────────────────────────────
section "Dependencias"
if $SKIP_DEPS; then p_warn "Saltadas (--skip-deps)."; else p_warn "A instalar..."; npm install && p_ok "Instaladas." || abort "npm install falhou."; fi

# ── 7. Prisma + Migracoes ───────────────────────────────────────────
run_prisma

# ── 8. Iniciar servidor ─────────────────────────────────────────────
section "Iniciar servidor"
if $PROD_MODE; then
  p_warn "Modo PRODUCAO (start:prod)..."; npm run start:prod &
else
  p_warn "Modo DEV (start:dev)..."; npm run start:dev &
fi
SERVER_PID=$!

wait_for_health "$SERVER_PID" "$HEALTH_URL" 15 || true

# ── 9. Resumo ────────────────────────────────────────────────────────
hr
section "Resumo"
p_ok "Ambiente configurado."
echo ""
p_bold "Servidor:    http://localhost:${PORT}"
p_bold "Health:      http://localhost:${PORT}/api/v1/ops/health/live"
p_bold "API Ref:     http://localhost:${PORT}/api/v1/reference"
p_bold "Metrics:     http://localhost:${PORT}/api/v1/ops/metrics"
echo ""
p_bold "Log:         ${LOG_FILE}"
hr

wait "$SERVER_PID" 2>/dev/null || true
