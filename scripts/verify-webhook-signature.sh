#!/usr/bin/env bash
# ============================================================================
# verify-webhook-signature.sh
# Ferramenta standalone para validar assinaturas HMAC-SHA256 de webhooks.
# Requer apenas bash e openssl. Suporta output em PT ou EN via LANG.
# ============================================================================
set -euo pipefail

# --- Internacionalizacao ----------------------------------------------------
if [[ "${LANG:-}" =~ ^pt_(PT|BR) ]]; then
  MSG_USAGE="Uso"
  MSG_DESC="Ferramenta para verificar assinatura HMAC-SHA256 de webhooks do Arkhe"
  MSG_ARGS="Argumentos"
  MSG_SECRET="Segredo do webhook"
  MSG_TS="Timestamp Unix (header x-provider-timestamp)"
  MSG_SIG="Assinatura recebida (header x-provider-signature)"
  MSG_PAYLOAD="Caminho para ficheiro JSON com o corpo do webhook (ou stdin)"
  MSG_EX="Exemplos"
  MSG_EX1='./verify-webhook-signature.sh "segredo123" "1700000000" "v1=abc..." payload.json'
  MSG_EX2='cat payload.json | ./verify-webhook-signature.sh "segredo123" "1700000000" "v1=abc..."'
  MSG_ERR_ARGS="Erro: sao necessarios 3 argumentos (secret, timestamp, assinatura)"
  MSG_ERR_FILE="Erro: ficheiro nao encontrado"
  MSG_ERR_PAYLOAD="Erro: payload vazio"
  MSG_VALID="Assinatura VALIDA"
  MSG_INVALID="Assinatura INVALIDA"
  MSG_EXPECTED="Esperada"
  MSG_RECEIVED="Recebida"
  MSG_HINT="Dica: verifique se o timestamp, o corpo do payload e o segredo estao corretos"
else
  MSG_USAGE="Usage"
  MSG_DESC="Tool to verify HMAC-SHA256 signatures of Arkhe webhooks"
  MSG_ARGS="Arguments"
  MSG_SECRET="Webhook shared secret"
  MSG_TS="Unix timestamp (x-provider-timestamp header)"
  MSG_SIG="Received signature (x-provider-signature header)"
  MSG_PAYLOAD="Path to JSON file with webhook body, or stdin"
  MSG_EX="Examples"
  MSG_EX1='./verify-webhook-signature.sh "mysecret" "1700000000" "v1=abc..." payload.json'
  MSG_EX2='cat payload.json | ./verify-webhook-signature.sh "mysecret" "1700000000" "v1=abc..."'
  MSG_ERR_ARGS="Error: 3 arguments required (secret, timestamp, signature)"
  MSG_ERR_FILE="Error: file not found"
  MSG_ERR_PAYLOAD="Error: empty payload"
  MSG_VALID="Signature VALID"
  MSG_INVALID="Signature INVALID"
  MSG_EXPECTED="Expected"
  MSG_RECEIVED="Received"
  MSG_HINT="Hint: check that the timestamp, payload body, and secret are correct"
fi

usage() {
  cat <<EOF
${MSG_USAGE}: $(basename "$0") <webhook_secret> <timestamp> <assinatura_recebida> [payload.json]

  ${MSG_DESC}.

${MSG_ARGS}:
  webhook_secret        ${MSG_SECRET}
  timestamp             ${MSG_TS}
  assinatura_recebida   ${MSG_SIG}
  payload.json          ${MSG_PAYLOAD}

${MSG_EX}:
  ${MSG_EX1}
  ${MSG_EX2}
EOF
  exit 0
}

# --- Parse de argumentos ----------------------------------------------------
if [[ $# -lt 3 ]]; then
  usage
fi

webhook_secret="$1"
timestamp="$2"
received_signature="$3"
payload_file="${4:-}"

# --- Leitura do payload -----------------------------------------------------
if [[ -n "$payload_file" ]]; then
  if [[ ! -f "$payload_file" ]]; then
    echo "${MSG_ERR_FILE}: $payload_file" >&2
    exit 2
  fi
  payload=$(cat "$payload_file")
else
  payload=$(cat)
fi

if [[ -z "$payload" ]]; then
  echo "${MSG_ERR_PAYLOAD}" >&2
  exit 2
fi

# --- Calculo da assinatura --------------------------------------------------
signing_string="${timestamp}.${payload}"
expected_raw=$(printf '%s' "$signing_string" | openssl dgst -sha256 -hmac "$webhook_secret" -hex)
expected=$(echo "$expected_raw" | awk '{print $2}')

# --- Normalizacao da assinatura recebida ------------------------------------
# Remove prefixo "v1=" (case-insensitive) e converte para lowercase
received_clean=$(echo "$received_signature" | sed 's/^v1=//I' | tr '[:upper:]' '[:lower:]')

# --- Comparacao -------------------------------------------------------------
if [[ "$expected" == "$received_clean" ]]; then
  echo "---"
  echo "  ${MSG_VALID}"
  echo "  ${MSG_EXPECTED}: v1=${expected}"
  echo "  ${MSG_RECEIVED}: v1=${received_clean}"
  echo "---"
  exit 0
else
  echo "---"
  echo "  ${MSG_INVALID}"
  echo "  ${MSG_EXPECTED}: v1=${expected}"
  echo "  ${MSG_RECEIVED}: v1=${received_clean}"
  echo ""
  echo "  ${MSG_HINT}."
  echo "---"
  exit 1
fi
