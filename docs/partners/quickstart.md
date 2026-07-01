# Guia de Integração Rápida — Arkhe Core

> Cria o teu primeiro escrow em menos de 30 minutos com acesso ao ambiente sandbox.

---

## 1. Introdução

Arkhe Core é uma API de orquestração de escrow não-custodial. O Arkhe coordena o
ciclo de vida da transação, gera instruções de pagamento (depósito, libertação,
reembolso), valida webhooks dos provedores financeiros e mantém um livro-razão
auditável com encadeamento hash — **mas nunca detém os fundos**. Quem move o
dinheiro é o provedor financeiro autorizado por ti.

---

## 2. Pré-requisitos

| Recurso                     | Obrigatório? | Notas                                        |
|-----------------------------|--------------|----------------------------------------------|
| API Key fornecida pela equipa Arkhe | Sim     | Inclui `x-partner-id` (UUID) e `x-api-key`    |
| Ambiente sandbox em execução | Sim          | URL base: `https://sandbox.arkhe.io/api/v1`   |
| `curl` (ou ferramenta similar) | Sim        | Testado com `curl` nos exemplos abaixo       |
| Node.js 20+                 | Não          | Útil apenas se quiseres usar o SDK (em breve) |
| `jq`                        | Não          | Ajuda a formatar JSON na consola             |

> As credenciais são fornecidas pela equipa Arkhe durante o onboarding.
> Se ainda não tens as tuas, escreve para **partners@arkhe.io**.

---

## 3. Fluxo completo (passo a passo)

### 3.1 Criar um escrow

Um escrow nasce no estado `PENDING_DEPOSIT` e precisa que o comprador deposite
o valor para avançar.

```bash
curl -X POST https://sandbox.arkhe.io/api/v1/escrows \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}' \
  -H 'Idempotency-Key: {{IDEMPOTENCY_KEY}}' \
  -H 'Content-Type: application/json' \
  -d '{
    "externalReference": "pedido_001",
    "amountMinor": "25000000",
    "currency": "AOA",
    "buyerReference": "comprador_abc",
    "sellerReference": "vendedor_xyz",
    "description": "Telemóvel recondicionado - mercado protegido",
    "providerCode": "SANDBOX_PSP"
  }'
```

**Resposta esperada (HTTP 201):**

```json
{
  "id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "externalReference": "pedido_001",
  "amountMinor": "25000000",
  "currency": "AOA",
  "status": "PENDING_DEPOSIT",
  "version": 1,
  "buyerReference": "comprador_abc",
  "sellerReference": "vendedor_xyz",
  "escrowStrategy": "STANDARD",
  "createdAt": "2026-06-30T10:00:00.000Z",
  "updatedAt": "2026-06-30T10:00:00.000Z"
}
```

Guarda o `id` devolvido — vais precisar dele nos passos seguintes.

> **Nota sobre idempotência:** O header `Idempotency-Key` garante que podes
> repetir o pedido sem criar escrows duplicados. Usa um valor único por
> operação (ex.: UUID v4).

---

### 3.2 Consultar o estado do escrow

```bash
curl -X GET https://sandbox.arkhe.io/api/v1/escrows/{{ESCROW_ID}} \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}'
```

**Resposta esperada (HTTP 200):**

```json
{
  "id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "status": "PENDING_DEPOSIT",
  "amountMinor": "25000000",
  "currency": "AOA",
  "buyerReference": "comprador_abc",
  "sellerReference": "vendedor_xyz",
  "version": 1,
  "createdAt": "2026-06-30T10:00:00.000Z",
  "updatedAt": "2026-06-30T10:00:00.000Z"
}
```

---

### 3.3 Simular o depósito via webhook do PSP sandbox

No ambiente sandbox, simulamos a confirmação do provedor financeiro enviando um
webhook para a API. O Arkhe valida a assinatura HMAC, regista o evento na
inbox e avança o estado do escrow para `FUNDS_SECURED`.

Primeiro, descobre o `id` da PaymentInstruction do tipo `DEPOSIT` que foi
criada automaticamente:

```bash
curl -X GET https://sandbox.arkhe.io/api/v1/escrows/{{ESCROW_ID}}/payment-instructions \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}'
```

**Resposta esperada (HTTP 200):**

```json
[
  {
    "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "transactionId": "0f8fad5b-d9cb-469f-a165-70867728950e",
    "type": "DEPOSIT",
    "amountMinor": "25000000",
    "currency": "AOA",
    "status": "PENDING",
    "providerCode": "SANDBOX_PSP",
    "idempotencyKey": "dep-abc123",
    "createdAt": "2026-06-30T10:00:00.000Z",
    "updatedAt": "2026-06-30T10:00:00.000Z"
  }
]
```

Guarda o `id` da PaymentInstruction — é o `{{PAYMENT_INSTRUCTION_ID}}` do passo seguinte.

Agora envia o webhook de confirmação. O cálculo da assinatura HMAC está
explicado na secção 4. Podes usar o script exemplo em Node.js para gerar a
assinatura automaticamente:

```bash
TIMESTAMP=$(date +%s)
BODY='{
  "providerEventId": "evt_deposito_001",
  "providerCode": "SANDBOX_PSP",
  "partnerId": "'"$PARTNER_ID"'",
  "eventType": "payment.deposit.succeeded",
  "transactionId": "'"$ESCROW_ID"'",
  "paymentInstructionId": "'"$PAYMENT_INSTRUCTION_ID"'",
  "instructionType": "DEPOSIT",
  "instructionStatus": "SUCCEEDED",
  "providerReference": "ref_sandbox_dep_001",
  "amountMinor": "25000000",
  "currency": "AOA",
  "occurredAt": "'"$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"'",
  "reason": "Depósito confirmado pelo sandbox PSP"
}'

SIGNATURE=$(echo -n "$TIMESTAMP.$BODY" \
  | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | sed 's/^.* //')

curl -X POST https://sandbox.arkhe.io/api/v1/webhooks/providers/sandbox \
  -H 'x-partner-id: '"$PARTNER_ID" \
  -H 'x-provider-event-id: evt_deposito_001' \
  -H "x-provider-signature: v1=${SIGNATURE}" \
  -H "x-provider-timestamp: ${TIMESTAMP}" \
  -H 'Content-Type: application/json' \
  -d "$BODY"
```

**Resposta esperada (HTTP 201):**

```json
{
  "received": true,
  "provider": "sandbox",
  "providerEventId": "evt_deposito_001",
  "status": "PROCESSED",
  "message": "Webhook recebido e processado com sucesso."
}
```

Confirma que o escrow está agora com fundos garantidos:

```bash
curl -s https://sandbox.arkhe.io/api/v1/escrows/{{ESCROW_ID}} \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}' | jq '.status'
# "FUNDS_SECURED"
```

---

### 3.4 Simular o ciclo de cumprimento (opcional, para escrows físicos)

Se o teu modelo de negócio inclui expedição e entrega, podes marcar esses
marcos operacionais. Nenhum dinheiro é movido — são apenas estados de
cumprimento.

```bash
# Marcar como expedido
curl -X POST https://sandbox.arkhe.io/api/v1/escrows/{{ESCROW_ID}}/mark-dispatched \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}' \
  -H 'Content-Type: application/json' \
  -d '{"reason": "Enviado pelos correios, tracking CT123456789AO"}'

# Marcar como entregue
curl -X POST https://sandbox.arkhe.io/api/v1/escrows/{{ESCROW_ID}}/mark-delivered \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}' \
  -H 'Content-Type: application/json' \
  -d '{"reason": "Comprador confirmou receção"}'
```

Ambos devolvem HTTP 200 com o estado atualizado do escrow.

---

### 3.5 Solicitar a libertação do pagamento

Quando o cumprimento estiver concluído (ou se usares o modelo standard sem
etapas de cumprimento, diretamente após `FUNDS_SECURED`), pede a libertação:

```bash
curl -X POST https://sandbox.arkhe.io/api/v1/escrows/{{ESCROW_ID}}/request-release \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}' \
  -H 'Idempotency-Key: {{IDEMPOTENCY_KEY}}' \
  -H 'Content-Type: application/json' \
  -d '{
    "provider": "SANDBOX_PSP"
  }'
```

**Resposta esperada (HTTP 201):**

```json
{
  "id": "57f4f930-75e4-4cf0-99ec-8e247237741a",
  "transactionId": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "type": "RELEASE",
  "amountMinor": "25000000",
  "currency": "AOA",
  "status": "PENDING",
  "providerCode": "SANDBOX_PSP",
  "idempotencyKey": "release-9d67f9ef-a86b-442b-8a65-9ad69c0d9477",
  "createdAt": "2026-06-30T10:05:00.000Z",
  "updatedAt": "2026-06-30T10:05:00.000Z"
}
```

O estado do escrow passa a `RELEASE_PENDING`. O dinheiro ainda não foi movido
— a instrução de pagamento precisa de ser confirmada pelo provedor financeiro.

Na sandbox, simula a confirmação enviando o webhook de `SUCCEEDED` para a
PaymentInstruction do tipo `RELEASE` (segue o mesmo formato do passo 3.3, mas
com `instructionType: "RELEASE"` e `instructionStatus: "SUCCEEDED"`).

Após a confirmação, o escrow transita para `COMPLETED` e o registo
no ledger reflete a saída dos fundos.

---

### 3.6 Verificar o ledger técnico

O Arkhe mantém um livro-razão com hash chain para cada escrow. Podes verificar
a integridade a qualquer momento:

```bash
# Listar entradas do ledger
curl https://sandbox.arkhe.io/api/v1/escrows/{{ESCROW_ID}}/ledger \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}'

# Verificar a cadeia de hashes
curl https://sandbox.arkhe.io/api/v1/escrows/{{ESCROW_ID}}/ledger/verify \
  -H 'x-partner-id: {{PARTNER_ID}}' \
  -H 'x-api-key: {{API_KEY}}'
```

**Resposta da verificação (HTTP 200):**

```json
{
  "transactionId": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "isValid": true,
  "totalEntries": 4
}
```

---

## 4. Assinatura HMAC de webhooks

Todo o webhook enviado pelo provedor financeiro (ou simulado na sandbox) deve
ser assinado com HMAC-SHA256. O Arkhe rejeita eventos sem assinatura válida.

### 4.1 Fórmula

```
signingString  = timestamp + "." + rawBody
hmac           = HMAC-SHA256(signingString, webhookSecret)
signature      = "v1=" + hmac.toLowerCase()
```

- **timestamp**: Unix timestamp em segundos (ex.: `1760000000`).
- **rawBody**: corpo JSON exato do webhook, sem formatação extra — `\n` não são adicionados.
- **webhookSecret**: chave secreta partilhada fornecida pela equipa Arkhe (configurada no ambiente sandbox como `WEBHOOK_PROVIDER_{PROVIDER}_SECRET`).

### 4.2 Exemplo em Node.js

```javascript
const crypto = require('crypto');

const secret = '{{WEBHOOK_SECRET}}';
const timestamp = Math.floor(Date.now() / 1000);
const body = JSON.stringify({
  providerEventId: 'evt_exemplo_001',
  providerCode: 'SANDBOX_PSP',
  partnerId: '{{PARTNER_ID}}',
  eventType: 'payment.deposit.succeeded',
  transactionId: '{{ESCROW_ID}}',
  paymentInstructionId: '{{PAYMENT_INSTRUCTION_ID}}',
  instructionType: 'DEPOSIT',
  instructionStatus: 'SUCCEEDED',
  providerReference: 'ref_001',
  amountMinor: '25000000',
  currency: 'AOA',
  occurredAt: new Date().toISOString()
});

const hmac = crypto.createHmac('sha256', secret)
  .update(`${timestamp}.${body}`)
  .digest('hex');

const signature = `v1=${hmac}`;

console.log('Timestamp:', timestamp);
console.log('Signature:', signature);
```

### 4.3 Headers obrigatórios do webhook

| Header                  | Descrição                                      |
|-------------------------|------------------------------------------------|
| `x-partner-id`          | UUID do parceiro (mesmo do escrow)             |
| `x-provider-event-id`   | Identificador único do evento no provedor      |
| `x-provider-signature`  | Assinatura no formato `v1=<hex>`               |
| `x-provider-timestamp`  | Unix timestamp em segundos                     |

### 4.4 Tolerância temporal

O Arkhe rejeita webhooks com timestamp fora de uma janela de **300 segundos**
(configurável via `WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS`). Certifica-te de que
o relógio do teu sistema está sincronizado com NTP.

### 4.5 Script standalone de verificacao

O Arkhe fornece um script bash autonomo para validar assinaturas de webhook
sem depender de Node.js. O script aceita o segredo, timestamp, assinatura
recebida e o corpo do webhook, e mostra se a assinatura e valida ou nao.

```bash
# Com ficheiro JSON
./scripts/verify-webhook-signature.sh "${WEBHOOK_SECRET}" "${TIMESTAMP}" "${SIGNATURE}" payload.json

# Com stdin
cat payload.json | ./scripts/verify-webhook-signature.sh "${WEBHOOK_SECRET}" "${TIMESTAMP}" "${SIGNATURE}"
```

**Output esperado (assinatura valida):**

```
---
  Signature VALID
  Expected: v1=11e28a794c8205f485b392c679962f4e71415fdcddd16c727869dce4cc29e3cc
  Received: v1=11e28a794c8205f485b392c679962f4e71415fdcddd16c727869dce4cc29e3cc
---
```

O script funciona em Linux, macOS e WSL. Para output em portugues, define
`LANG=pt_PT` ou `LANG=pt_BR` antes de executar.

---

## 5. Ciclo de vida do escrow (mapeamento de estados)

```


PENDING_DEPOSIT
      |
      v (depósito confirmado via webhook)
FUNDS_SECURED
      |
      v (opcional: cumprimento)
FULFILLMENT_PENDING -> DISPATCHED -> DELIVERED -> INSPECTION_WINDOW
      |
      v (solicitação de libertação)
RELEASE_PENDING
      |
      v (confirmação do provedor via webhook)
COMPLETED
```

Estados de exceção: `DISPUTE`, `REFUND_PENDING` / `REFUND_FAILED` / `REFUNDED`,
`RELEASE_FAILED`, `DEPOSIT_FAILED`, `DEPOSIT_EXPIRED`, `CANCELLED`,
`MANUAL_REVIEW`.

---

## 6. Documentação adicional

| Recurso                | Link                                              |
|------------------------|---------------------------------------------------|
| API Reference (Swagger) | `https://sandbox.arkhe.io/api/v1/docs` (se ativado) |
| Postman Collection     | [`arkhe.postman_collection.json`](/docs/partners/arkhe.postman_collection.json)                              |
| SDK JavaScript/TypeScript | Brevemente disponível                            |
| Runbook Operacional    | [`docs/operations/runbook.md`](/docs/operations/runbook.md) |

> Para ativar a documentação Swagger no teu ambiente, define a variável
> `ENABLE_API_DOCS=true` no arranque do servidor.

---

## 7. Contactos de suporte

| Canal              | Endereço            |
|--------------------|---------------------|
| Email              | partners@arkhe.io   |
| Documentação       | docs.arkhe.io       |

---

**Versão do documento:** 1.0 — Junho 2026
**Compatível com:** Arkhe Core v0.1.0
