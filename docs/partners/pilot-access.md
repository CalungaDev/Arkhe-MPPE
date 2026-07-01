# 🚀 Arkhe Core — Acesso ao Ambiente Piloto

> **Parceiro:** [Nome do Parceiro]
> **Data de ativação:** [data]
> **Ambiente:** Staging / Sandbox
> **Validade:** Período do piloto (a definir)

---

## Informação do Ambiente

| Item | Valor |
|------|-------|
| **URL base da API** | `http://<IP_DO_SERVIDOR>:3000/api/v1` |
| **Partner ID** | `[gerado durante onboarding]` |
| **API Key** | `[gerada durante onboarding — não recuperável]` |
| **Webhook Secret** | `[gerado durante onboarding]` |
| **Provider PSP** | `SANDBOX_PSP` |

> ⚠️ **A API Key não pode ser recuperada depois de gerada.**  
> ⚠️ **O Webhook Secret deve ser partilhado de forma segura** (canal encriptado, link expirável, ou entrega presencial).

---

## Escrows de Exemplo

O ambiente contém escrows de demonstração (`metadata.demo: true`) para exploração inicial:

| Estado | Montante | Moeda | Descrição |
|--------|----------|-------|-----------|
| `PENDING_DEPOSIT` | 15,000 AOA | AOA | Aguardando depósito do comprador |
| `FUNDS_SECURED` | 25,000 AOA | AOA | Fundos depositados e seguros |

> 💡 Os escrows de exemplo têm `metadata.demo: true` para serem facilmente identificados e limpos no final do piloto.

---

## Como Começar

### 1. Verificar que o ambiente está ativo

```bash
curl -s http://<IP_DO_SERVIDOR>:3000/api/v1/ops/health/live
# Esperado: {"status":"ok"}
```

### 2. Listar os teus escrows

```bash
curl -s http://<IP_DO_SERVIDOR>:3000/api/v1/escrows \
  -H "x-partner-id: <PARTNER_ID>" \
  -H "x-api-key: <API_KEY>" | jq .
```

### 3. Criar um novo escrow

```bash
curl -X POST http://<IP_DO_SERVIDOR>:3000/api/v1/escrows \
  -H "Content-Type: application/json" \
  -H "x-partner-id: <PARTNER_ID>" \
  -H "x-api-key: <API_KEY>" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "externalReference": "meu_primeiro_escrow",
    "amountMinor": "5000000",
    "currency": "AOA",
    "buyerReference": "comprador_001",
    "sellerReference": "vendedor_001",
    "description": "Primeiro escrow do parceiro piloto",
    "providerCode": "SANDBOX_PSP"
  }' | jq .
```

### 4. Simular um depósito (sandbox PSP)

Após criar um escrow em `PENDING_DEPOSIT`, podes simular o depósito com:

```bash
# Obter o webhook secret do sandbox (partilhado pela equipa Arkhe)
SANDBOX_SECRET="sandbox_webhook_secret"

# Preparar payload do webhook
ESCROW_ID="<id-do-escrow-criado>"
TIMESTAMP=$(date +%s)
PAYLOAD='{"providerEventId":"dep_001","providerReference":"PSP_REF_001","escrowId":"'$ESCROW_ID'","amountMinor":"5000000","currency":"AOA"}'

# Calcular assinatura HMAC-SHA256
SIGNING_STRING="${TIMESTAMP}.${PAYLOAD}"
SIGNATURE=$(printf '%s' "$SIGNING_STRING" | openssl dgst -sha256 -hmac "$SANDBOX_SECRET" -hex | awk '{print $2}')

# Enviar webhook
curl -X POST http://<IP_DO_SERVIDOR>:3000/api/v1/webhooks/providers/sandbox \
  -H "Content-Type: application/json" \
  -H "x-provider-timestamp: ${TIMESTAMP}" \
  -H "x-provider-signature: v1=${SIGNATURE}" \
  -d "$PAYLOAD"
```

---

## Links Úteis

| Recurso | Link |
|---------|------|
| **Guia de Integração Rápida** | [quickstart.md](./quickstart.md) |
| **API Reference (Swagger)** | `http://<IP_DO_SERVIDOR>:3000/api/v1/reference` |
| **Postman Collection** | [arkhe.postman_collection.json](./arkhe.postman_collection.json) |
| **Script de verificação de webhooks** | [verify-webhook-signature.sh](../../scripts/verify-webhook-signature.sh) |

---

## Webhooks

Quando configurares o teu endpoint de webhook, o Arkhe irá notificar-te sobre:

| Evento | Descrição |
|--------|-----------|
| `escrow.status.changed` | Alteração de estado do escrow |
| `payment.received` | Confirmação de depósito |
| `payment.released` | Confirmação de libertação |
| `payment.refunded` | Confirmação de reembolso |

### Formato do payload do webhook

```json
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
```

### Validar assinatura de webhook

```bash
# Guarda o payload recebido num ficheiro
echo '{"type":"escrow.status.changed",...}' > payload.json

# Valida a assinatura com o Webhook Secret do parceiro
bash scripts/verify-webhook-signature.sh \
  "<WEBHOOK_SECRET>" \
  "<x-provider-timestamp>" \
  "<x-provider-signature>" \
  payload.json
```

---

## Fluxo Completo do Escrow

```
Criação → PENDING_DEPOSIT → FUNDS_SECURED → INSPECTION_WINDOW
  → RELEASE_PENDING → RELEASED
```

1. **Criação** — O parceiro cria um escrow via API
2. **PENDING_DEPOSIT** — Aguarda o depósito do comprador
3. **FUNDS_SECURED** — Depósito confirmado pelo PSP
4. **INSPECTION_WINDOW** — Período de inspeção (configurável)
5. **RELEASE_PENDING** — Aguarda confirmação de libertação
6. **RELEASED** — Fundos libertados ao vendedor

Estados alternativos: `EXPIRED`, `REFUNDED`, `DISPUTED`, `CANCELLED`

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
5. Rota todas as comunicações sobre credenciais através de canais encriptados.
