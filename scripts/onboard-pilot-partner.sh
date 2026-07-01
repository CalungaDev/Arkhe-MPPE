#!/usr/bin/env bash
# =============================================================================
# Arkhe Core — Onboard Partner Piloto (Tarefa 1, Sprint 3)
# =============================================================================
# Script automatizado para preparar o ambiente staging para um parceiro piloto.
#
# Uso:
#   ./scripts/onboard-pilot-partner.sh [--env-file .env] [--partner-name "Nome"] \
#     [--partner-email "email@example.com"] [--business-name "Empresa Lda"]
#
# Pré-requisitos:
#   - Arkhe Core a correr em localhost:3000 (ou BASE_URL configurada)
#   - curl e jq instalados
#   - Credenciais admin configuradas no .env
#
# Funcionalidades:
#   1. Login como admin
#   2. Cria tenant do parceiro
#   3. Gera API key + webhook secret
#   4. Cria escrows de exemplo (PENDING_DEPOSIT e FUNDS_SECURED)
#   5. Gera ficheiro de acesso docs/partners/pilot-access.md
# =============================================================================

set -euo pipefail

# ── Configuração ──────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$SCRIPT_DIR"

BASE_URL="${BASE_URL:-http://localhost:3000}"
ENV_FILE="${ENV_FILE:-.env}"
PARTNER_NAME="${PARTNER_NAME:-Parceiro Piloto}"
PARTNER_EMAIL="${PARTNER_EMAIL:-piloto@exemplo.com}"
BUSINESS_NAME="${BUSINESS_NAME:-Empresa Piloto Lda}"
ALLOWLIST="${ALLOWLIST:-[\"0.0.0.0/0\"]}"

# Cores
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[0;33m'; CYAN='\033[0;36m'
BOLD='\033[1m'; NC='\033[0m'

# ── Parse de argumentos ────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)     ENV_FILE="$2"; shift 2 ;;
    --base-url)     BASE_URL="$2"; shift 2 ;;
    --partner-name) PARTNER_NAME="$2"; shift 2 ;;
    --partner-email) PARTNER_EMAIL="$2"; shift 2 ;;
    --business-name) BUSINESS_NAME="$2"; shift 2 ;;
    --allowlist)    ALLOWLIST="$2"; shift 2 ;;
    --help)         grep "^#" "$0" | grep -v "^#!/" | sed 's/^# //'; exit 0 ;;
    *)              echo "Argumento desconhecido: $1"; exit 1 ;;
  esac
done

# ── Helpers ───────────────────────────────────────────────────────────────
section()    { echo ""; echo -e "${CYAN}==>${NC} ${BOLD}$*${NC}"; }
p_ok()       { echo -e "    ${GREEN}[OK]${NC}  $1"; }
p_err()      { echo -e "    ${RED}[ERRO]${NC} $1"; }
p_warn()     { echo -e "    ${YELLOW}[...]${NC} $1"; }
p_info()     { echo -e "    ${BOLD}$*${NC}"; }

abort()      { p_err "$1"; exit 1; }

env_get() {
  local key="$1" file="${2:-$ENV_FILE}"
  grep -E "^[[:space:]]*${key}=" "$file" 2>/dev/null | head -1 \
    | sed -E 's/^[[:space:]]*[^=]*=[[:space:]]*//; s/^"//; s/"$//; s/^'"'"'//; s/'"'"'$//'
}

# ── Validar dependências ──────────────────────────────────────────────────
for cmd in curl jq openssl; do
  if ! command -v "$cmd" &>/dev/null; then
    abort "Dependência em falta: $cmd. Instala com: apt-get install $cmd"
  fi
done

# ── Verificar se o servidor está a correr ─────────────────────────────────
section "1. A verificar servidor em ${BASE_URL}"

HEALTH_CODE=$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}/api/v1/ops/health/live" 2>/dev/null || echo "000")
if [[ "$HEALTH_CODE" != "200" ]]; then
  abort "Servidor não está a responder em ${BASE_URL}. Código HTTP: ${HEALTH_CODE}"
fi
p_ok "Servidor a responder (HTTP ${HEALTH_CODE})"

# ── Login como admin ──────────────────────────────────────────────────────
section "2. Login como admin"

ADMIN_USERNAME=$(env_get "ADMIN_AUTH_USERNAME" "$ENV_FILE") && [[ -n "$ADMIN_USERNAME" ]] || ADMIN_USERNAME="admin"
ADMIN_PASSWORD="admin123"

LOGIN_RESPONSE=$(curl -s -X POST "${BASE_URL}/api/v1/admin/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"${ADMIN_USERNAME}\",\"password\":\"${ADMIN_PASSWORD}\"}")

ADMIN_TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r '.accessToken // empty')
if [[ -z "$ADMIN_TOKEN" ]]; then
  abort "Falha no login admin. Resposta: $(echo "$LOGIN_RESPONSE" | head -c 200)"
fi
p_ok "Login admin bem-sucedido"

# ── Criar parceiro ────────────────────────────────────────────────────────
section "3. Criar parceiro: ${PARTNER_NAME}"

PARTNER_RESPONSE=$(curl -s -X POST "${BASE_URL}/api/v1/admin/partners" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -d "{
    \"name\": \"${PARTNER_NAME}\",
    \"email\": \"${PARTNER_EMAIL}\",
    \"businessName\": \"${BUSINESS_NAME}\",
    \"allowlist\": ${ALLOWLIST},
    \"requestSignatureRequired\": true
  }")

PARTNER_ID=$(echo "$PARTNER_RESPONSE" | jq -r '.id // empty')
if [[ -z "$PARTNER_ID" ]]; then
  abort "Falha na criação do parceiro. Resposta: $(echo "$PARTNER_RESPONSE" | head -c 200)"
fi
p_ok "Parceiro criado com ID: ${PARTNER_ID}"

# ── Gerar API Key ─────────────────────────────────────────────────────────
section "4. Gerar API Key para o parceiro"

API_KEY_RESPONSE=$(curl -s -X POST "${BASE_URL}/api/v1/admin/partners/${PARTNER_ID}/api-keys" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -d '{
    "name": "Chave de integração piloto",
    "scopes": ["escrows:create", "escrows:read", "escrow:write", "webhooks:receive"],
    "expiresAt": null
  }')

API_KEY=$(echo "$API_KEY_RESPONSE" | jq -r '.apiKey // .key // empty')
API_KEY_ID=$(echo "$API_KEY_RESPONSE" | jq -r '.id // empty')

if [[ -z "$API_KEY" ]]; then
  abort "Falha na geração da API key. Resposta: $(echo "$API_KEY_RESPONSE" | head -c 200)"
fi
p_ok "API Key gerada: ${API_KEY:0:20}..."
p_warn "GUARDA ESTA CHAVE NUM LOCAL SEGURO! Não é recuperável depois."

# ── Gerar Webhook Secret ──────────────────────────────────────────────────
section "5. Gerar Webhook Secret para o parceiro"

WEBHOOK_SECRET=$(openssl rand -hex 32)
p_ok "Webhook Secret gerado: ${WEBHOOK_SECRET:0:20}..."

# ── Criar escrow 1: PENDING_DEPOSIT ──────────────────────────────────────
section "6. Criar escrows de exemplo"

echo ""
p_info "6.1 Escrow 1: PENDING_DEPOSIT (recém-criado)"

ESCROW1_RESPONSE=$(curl -s -X POST "${BASE_URL}/api/v1/escrows" \
  -H "Content-Type: application/json" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" \
  -H "Idempotency-Key: seed-pilot-$(date +%s)-001" \
  -d '{
    "amountMinor": "1500000",
    "currency": "AOA",
    "buyerReference": "buyer_demo",
    "sellerReference": "seller_demo",
    "description": "Escrow de demonstração — aguardando depósito",
    "externalReference": "demo_order_001",
    "metadata": { "demo": true, "status": "pending_deposit" }
  }')

ESCROW1_ID=$(echo "$ESCROW1_RESPONSE" | jq -r '.id // empty')
if [[ -z "$ESCROW1_ID" ]]; then
  p_warn "Falha ao criar escrow 1. Resposta: $(echo "$ESCROW1_RESPONSE" | head -c 150)"
else
  p_ok "Escrow 1 criado (PENDING_DEPOSIT): ${ESCROW1_ID}"
fi

# ── Criar escrow 2: preparar para FUNDS_SECURED ──────────────────────────
echo ""
p_info "6.2 Escrow 2: FUNDS_SECURED (depósito simulado)"

ESCROW2_RESPONSE=$(curl -s -X POST "${BASE_URL}/api/v1/escrows" \
  -H "Content-Type: application/json" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" \
  -H "Idempotency-Key: seed-pilot-$(date +%s)-002" \
  -d '{
    "amountMinor": "2500000",
    "currency": "AOA",
    "buyerReference": "buyer_demo",
    "sellerReference": "seller_demo",
    "description": "Escrow de demonstração — fundos seguros",
    "externalReference": "demo_order_002",
    "metadata": { "demo": true, "status": "funds_secured" }
  }')

ESCROW2_ID=$(echo "$ESCROW2_RESPONSE" | jq -r '.id // empty')
if [[ -z "$ESCROW2_ID" ]]; then
  p_warn "Falha ao criar escrow 2. Resposta: $(echo "$ESCROW2_RESPONSE" | head -c 150)"
  ESCROW2_STATUS="PENDING_DEPOSIT"
else
  ESCROW2_STATUS=$(echo "$ESCROW2_RESPONSE" | jq -r '.status // "PENDING_DEPOSIT"')
  p_ok "Escrow 2 criado (${ESCROW2_STATUS}): ${ESCROW2_ID}"

  # Simular depósito via sandbox PSP (se o escrow estiver em PENDING_DEPOSIT)
  if [[ "$ESCROW2_STATUS" == "PENDING_DEPOSIT" ]]; then
    echo ""
    p_info "6.3 Simular depósito no Escrow 2 via sandbox PSP..."

    # Buscar payment instruction de depósito
    PI_RESPONSE=$(curl -s "${BASE_URL}/api/v1/escrows/${ESCROW2_ID}" \
      -H "x-partner-id: ${PARTNER_ID}" \
      -H "x-api-key: ${API_KEY}")

    PI_ID=$(echo "$PI_RESPONSE" | jq -r '.paymentInstructions[]? | select(.type == "DEPOSIT") | .id // empty')

    if [[ -n "$PI_ID" ]]; then
      # Simular webhook de depósito do sandbox PSP
      SANDBOX_PSP_SECRET=$(env_get "WEBHOOK_PROVIDER_SANDBOX_PSP_SECRET" "$ENV_FILE")
      SANDBOX_PSP_SECRET="${SANDBOX_PSP_SECRET:-sandbox_webhook_secret}"

      TIMESTAMP=$(date +%s)
      PAYLOAD="{\"providerEventId\":\"dep_sim_$(date +%s)\",\"providerReference\":\"PSP_REF_$(openssl rand -hex 4)\",\"escrowId\":\"${ESCROW2_ID}\",\"amountMinor\":\"2500000\",\"currency\":\"AOA\"}"
      SIGNING_STRING="${TIMESTAMP}.${PAYLOAD}"
      SIGNATURE=$(printf '%s' "$SIGNING_STRING" | openssl dgst -sha256 -hmac "$SANDBOX_PSP_SECRET" -hex | awk '{print $2}')

      WEBHOOK_RESPONSE=$(curl -s -X POST "${BASE_URL}/api/v1/webhooks/providers/sandbox" \
        -H "Content-Type: application/json" \
        -H "x-provider-timestamp: ${TIMESTAMP}" \
        -H "x-provider-signature: v1=${SIGNATURE}" \
        -d "$PAYLOAD")

      WEBHOOK_STATUS=$(echo "$WEBHOOK_RESPONSE" | jq -r '.status // "unknown"')
      p_ok "Webhook de depósito enviado. Status: ${WEBHOOK_STATUS}"
    else
      p_warn "Não foi encontrada payment instruction de depósito para simular"
    fi
  fi
fi

# ── Guardar credenciais para o ficheiro de acesso ─────────────────────────
section "7. Gerar pacote de acesso para o parceiro"

ACCESS_FILE="docs/partners/pilot-access.md"

cat > "$ACCESS_FILE" << ACCESS_EOF
# 🚀 Arkhe Core — Acesso ao Ambiente Piloto

> **Parceiro:** ${PARTNER_NAME}
> **Data de ativação:** $(date -u +%Y-%m-%d)
> **Ambiente:** Staging / Sandbox
> **Validade:** Período do piloto (a definir)

---

## Informação do Ambiente

| Item | Valor |
|------|-------|
| **URL base da API** | \`${BASE_URL}/api/v1\` |
| **Partner ID** | \`${PARTNER_ID}\` |
| **API Key** | \`${API_KEY}\` |
| **Webhook Secret** | \`${WEBHOOK_SECRET}\` |
| **Provider PSP** | \`SANDBOX_PSP\` |

> ⚠️ **A API Key não pode ser recuperada depois de gerada.**  
> ⚠️ **O Webhook Secret deve ser partilhado de forma segura** (canal encriptado, link expirável, ou entrega presencial).

---

## Escrows de Exemplo

O ambiente contém escrows de demonstração para exploração inicial:

| ID | Estado | Montante | Moeda | Descrição |
|----|--------|----------|-------|-----------|
| \`${ESCROW1_ID:-N/A}\` | PENDING_DEPOSIT | 15,000 AOA | AOA | Aguardando depósito do comprador |
ACCESS_EOF

if [[ -n "${ESCROW2_ID:-}" ]]; then
  cat >> "$ACCESS_FILE" << ACCESS_EOF
| \`${ESCROW2_ID}\` | ${ESCROW2_STATUS} | 25,000 AOA | AOA | Fundos depositados e seguros |
ACCESS_EOF
fi

cat >> "$ACCESS_FILE" << ACCESS_EOF

> 💡 Os escrows de exemplo têm \`metadata.demo: true\` para serem facilmente identificados.
> Podem ser removidos no final do piloto com: \`curl -X DELETE ...\`

---

## Como Começar

### 1. Verificar que o ambiente está ativo

\`\`\`bash
curl -s ${BASE_URL}/api/v1/ops/health/live
# Esperado: {"status":"ok"}
\`\`\`

### 2. Listar os teus escrows

\`\`\`bash
curl -s ${BASE_URL}/api/v1/escrows \\
  -H "x-partner-id: ${PARTNER_ID}" \\
  -H "x-api-key: ${API_KEY}" | jq .
\`\`\`

### 3. Criar um novo escrow

\`\`\`bash
curl -X POST ${BASE_URL}/api/v1/escrows \\
  -H "Content-Type: application/json" \\
  -H "x-partner-id: ${PARTNER_ID}" \\
  -H "x-api-key: ${API_KEY}" \\
  -H "Idempotency-Key: \$(uuidgen)" \\
  -d '{
    "externalReference": "meu_primeiro_escrow",
    "amountMinor": "5000000",
    "currency": "AOA",
    "buyerReference": "comprador_001",
    "sellerReference": "vendedor_001",
    "description": "Primeiro escrow do parceiro piloto",
    "providerCode": "SANDBOX_PSP"
  }' | jq .
\`\`\`

---

## Links Úteis

| Recurso | Link |
|---------|------|
| **Guia de Integração Rápida** | [quickstart.md](./quickstart.md) |
| **API Reference (Swagger)** | [${BASE_URL}/api/v1/reference](${BASE_URL}/api/v1/reference) |
| **Postman Collection** | [arkhe.postman_collection.json](./arkhe.postman_collection.json) |
| **Script de verificação de webhooks** | [verify-webhook-signature.sh](../../scripts/verify-webhook-signature.sh) |

---

## Webhooks

Quando configurares o teu endpoint de webhook, o Arkhe irá notificar-te sobre:

- \`escrow.status.changed\` — Alteração de estado do escrow
- \`payment.received\` — Confirmação de depósito
- \`payment.released\` — Confirmação de libertação
- \`payment.refunded\` — Confirmação de reembolso

### Formato do payload do webhook

\`\`\`json
{
  "type": "escrow.status.changed",
  "id": "evt_abc123",
  "createdAt": "2026-06-30T12:00:00.000Z",
  "data": {
    "escrowId": "uuid-do-escrow",
    "previousStatus": "PENDING_DEPOSIT",
    "newStatus": "FUNDS_SECURED",
    "timestamp": "2026-06-30T12:00:00.000Z"
  }
}
\`\`\`

### Validar assinatura de webhook

\`\`\`bash
# Guarda o payload recebido num ficheiro
echo '{"type":"escrow.status.changed",...}' > payload.json

# Valida a assinatura
bash ../../scripts/verify-webhook-signature.sh \\
  "${WEBHOOK_SECRET}" \\
  "<x-provider-timestamp>" \\
  "<x-provider-signature>" \\
  payload.json
\`\`\`

---

## Suporte

Durante o piloto, qualquer questão ou incidente deve ser reportado:

- **Email:** partners@arkhe.io
- **Slack:** [#arkhe-piloto](https://arkhe.slack.com/archives/arkhe-piloto)
- **Tempo de resposta:** < 4h úteis

---

## Notas de Segurança

1. **Nunca partilhes a API Key ou Webhook Secret por email não encriptado.**
2. O ambiente de staging usa dados fictícios — **não uses dados reais de clientes**.
3. Todos os escrows de exemplo serão limpos no final do piloto.
4. O acesso pode ser revogado a qualquer momento em caso de uso indevido.
ACCESS_EOF

p_ok "Ficheiro de acesso gerado: ${ACCESS_FILE}"

# ── Resumo ────────────────────────────────────────────────────────────────
section "8. Resumo do Onboarding"

echo ""
p_info "┌──────────────────────────────────────────────────────────────┐"
p_info "│  PARCEIRO PILOTO ONBOARDED                                   │"
p_info "├──────────────────────────────────────────────────────────────┤"
p_info "│  Partner ID:     ${PARTNER_ID}"
p_info "│  Nome:           ${PARTNER_NAME}"
p_info "│  Email:          ${PARTNER_EMAIL}"
p_info "│  API Key:        ${API_KEY:0:20}..."
p_info "│  Webhook Secret: ${WEBHOOK_SECRET:0:20}..."
if [[ -n "${ESCROW1_ID:-}" ]]; then
p_info "│  Escrow 1 (PENDING): ${ESCROW1_ID:0:8}..."
fi
if [[ -n "${ESCROW2_ID:-}" ]]; then
p_info "│  Escrow 2 (${ESCROW2_STATUS}): ${ESCROW2_ID:0:8}..."
fi
p_info "├──────────────────────────────────────────────────────────────┤"
p_info "│  Ficheiro de acesso: ${ACCESS_FILE}"
p_info "│  Base URL:           ${BASE_URL}"
p_info "└──────────────────────────────────────────────────────────────┘"

echo ""
p_warn "GUARDA AS CREDENCIAIS NUM LOCAL SEGURO!"
p_warn "A API Key não é recuperável. O Webhook Secret deve ser partilhado de forma segura."
echo ""
p_ok "Onboarding concluído com sucesso!"
