# 🔌 Arkhe Core — Guia de Integração para PSP / Executor Financeiro

> **Versão:** 1.0.0 | **Última atualização:** 2026-06-30  
> **Público-alvo:** Engenheiros de PSP, bancos e executores financeiros  
> **Documentos relacionados:** [quickstart.md](../partners/quickstart.md) · [pilot-support.md](../partners/pilot-support.md) · [runbook.md](../operations/runbook.md)  
> **Código de referência:** `SandboxPspAdapter` (`src/modules/payments/infrastructure/adapters/sandbox-psp.adapter.ts`) · `RealPspHttpAdapter` (`src/modules/payments/infrastructure/adapters/real-psp-http.adapter.ts`)

---

## Índice

1. [Visão Geral](#1-visão-geral)
2. [Arquitetura da Integração](#2-arquitetura-da-integração)
3. [Interface a Implementar — API do PSP](#3-interface-a-implementar--api-do-psp)
4. [Contrato de Webhooks — Eventos que o PSP envia ao Arkhe](#4-contrato-de-webhooks--eventos-que-o-psp-envia-ao-arkhe)
5. [Autenticação e Assinatura HMAC](#5-autenticação-e-assinatura-hmac)
6. [Fluxo de Vida de um Pagamento](#6-fluxo-de-vida-de-um-pagamento)
7. [Exemplo de Fluxo Completo com curl](#7-exemplo-de-fluxo-completo-com-curl)
8. [Exemplo de Implementação TypeScript](#8-exemplo-de-implementação-typescript)
9. [Configuração do Provedor no Arkhe](#9-configuração-do-provedor-no-arkhe)
10. [Checklist de Integração](#10-checklist-de-integração)
11. [Resolução de Problemas Comuns](#11-resolução-de-problemas-comuns)

---

## 1. Visão Geral

O **Arkhe Core** é um orquestrador de escrow **não-custodial**. Isto significa que o Arkhe coordena o ciclo de vida das transações, gera instruções de pagamento, valida eventos financeiros e mantém um livro-razão auditável — **mas nunca detém os fundos**. Quem efetivamente move o dinheiro és tu, o **PSP / executor financeiro**.

### Papel de cada interveniente

```
┌──────────────────────┐     ┌──────────────────────┐     ┌──────────────────────┐
│                      │     │                      │     │                      │
│    PARCEIRO ARKHE    │     │     ARKHE CORE       │     │    PSP / EXECUTOR    │
│   (ex.: marketplace) │     │   (orquestrador)      │     │   (tu, o banco)      │
│                      │     │                      │     │                      │
│  • Consome a API     │────▶│  • Máquina de estados │────▶│  • Custodia fundos   │
│  • Cria escrows      │     │  • Gera instruções    │     │  • Executa depósitos │
│  • Recebe webhooks   │     │  • Valida webhooks    │     │  • Liberta fundos    │
│                      │     │  • Ledger + Audit     │     │  • Notifica via      │
│                      │     │                      │     │    webhook           │
└──────────────────────┘     └──────────────────────┘     └──────────────────────┘
```

### Tu, PSP, és responsável por:

1. **Implementar 4 operações financeiras** (depósito, libertação, reembolso, consulta de estado).
2. **Notificar o Arkhe quando o estado de uma instrução mudar** — através de webhooks assinados com HMAC.
3. **Fazer KYC/KYB, compliance, AML/CFT, e movimentação real de fundos** — o Arkhe não faz nada disto.
4. **Garantir idempotência** — o Arkhe pode repetir instruções em caso de timeout ou falha de rede.

### O Arkhe garante:

- A máquina de estados do escrow (nunca libertamos fundos sem as condições corretas).
- A consistência do ledger com hash chain.
- A entrega de webhooks ao parceiro.
- A reconciliação entre instruções emitidas e eventos recebidos.

---

## 2. Arquitetura da Integração

### 2.1 Diagrama de Sequência (Depósito)

```
PARTNER               ARKHE CORE                  PSP (TU)
   │                      │                          │
   │  POST /api/v1/escrows│                          │
   │─────────────────────▶│                          │
   │                      │  Cria escrow             │
   │                      │  Gera PAYMENT_INSTRUCTION│
   │                      │  (type=DEPOSIT)          │
   │                      │                          │
   │                      │  POST /payments/deposit  │
   │                      │─────────────────────────▶│
   │                      │                          │  Processa depósito
   │                      │                          │  (fora do Arkhe)
   │                      │                          │
   │                      │  POST /api/v1/webhooks/  │
   │                      │  providers/:providerCode  │
   │                      │◀─────────────────────────│
   │                      │  (webhook assinado HMAC) │
   │                      │                          │
   │                      │  Valida assinatura       │
   │                      │  Atualiza escrow para    │
   │                      │  FUNDS_SECURED           │
   │                      │                          │
   │  Webhook para       │                          │
   │  o parceiro ◀───────│                          │
   │                      │                          │
```

### 2.2 Provider Registry

O Arkhe usa um **registry de adapters** (`PaymentProviderRegistry`). Cada PSP implementa a interface `PaymentProviderAdapter` e regista-se com um código único (ex.: `BFA_PSP`, `BAI_PSP`, `SANDBOX_PSP`). Quando um parceiro cria um escrow, especifica qual o PSP a usar no campo `providerCode`:

```json
{
  "providerCode": "BFA_PSP",
  "amountMinor": "25000000",
  "currency": "AOA"
}
```

O Arkhe encaminha as instruções de pagamento para o adapter correto com base neste código.

---

## 3. Interface a Implementar — API do PSP

O teu PSP precisa de expor **3 endpoints REST** que o Arkhe consome, e **1 endpoint de consulta de estado**. Todos eles usam **HMAC** para autenticação (ver [Secção 5](#5-autenticação-e-assinatura-hmac)).

### 3.1 Resumo dos Métodos

| Método do Adapter | Endpoint no PSP (esperado) | Descrição |
|-------------------|---------------------------|-----------|
| `createPaymentInstruction` | `POST /payments/deposit-intents` | Solicitar depósito de fundos |
| `releasePayment` | `POST /payments/releases` | Libertar fundos para o vendedor |
| `refundPayment` | `POST /payments/refunds` | Devolver fundos ao comprador |
| `fetchPaymentStatus` | `GET /payments/status` | Consultar estado de uma instrução |

### 3.2 `POST /payments/deposit-intents` — Criar Intenção de Depósito

**Request (Arkhe → PSP):**

```json
{
  "partnerId": "uuid-do-parceiro",
  "paymentInstructionId": "uuid-da-instrucao-arkhe",
  "transactionId": "uuid-do-escrow",
  "amountMinor": "25000000",
  "currency": "AOA",
  "idempotencyKey": "uuid-para-idempotencia",
  "providerReference": "ref_do_psp_se_existir"
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `partnerId` | UUID v4 | Sim | Identificador do parceiro que criou o escrow |
| `paymentInstructionId` | UUID v4 | Sim | ID interno da instrução no Arkhe |
| `transactionId` | UUID v4 | Sim | ID do escrow |
| `amountMinor` | String (numérica) | Sim | Montante em unidades menores (ex.: 25000000 = 25,000.00 AOA) |
| `currency` | String (3 chars) | Sim | Código ISO 4217 (ex.: AOA, USD, EUR) |
| `idempotencyKey` | UUID v4 | Sim | Chave de idempotência — se receberes a mesma chave duas vezes, deves retornar o mesmo resultado sem executar novamente |
| `providerReference` | String | Não | Referência devolvida pelo PSP num passo anterior (ex.: se estás a retentar) |

**Headers do request:**

| Header | Formato | Obrigatório | Descrição |
|--------|---------|-------------|-----------|
| `content-type` | `application/json` | Sim | — |
| `x-arkhe-timestamp` | Unix timestamp (segundos) | Sim | Timestamp do momento do pedido |
| `x-arkhe-signature` | `v1=<hex>` | Sim | Assinatura HMAC-SHA256 (ver Secção 5) |
| `authorization` | `Bearer <token>` | Se configurado | Token de API se o PSP exigir (opcional) |

**Response esperada (PSP → Arkhe, HTTP 200/201):**

```json
{
  "providerReference": "PSP_DEP_20260701_ABC123",
  "status": "PROCESSING",
  "success": true
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `providerReference` | String | Sim | Referência única do PSP para esta instrução |
| `status` | String | Sim | Um de: `PROCESSING`, `SUCCEEDED`, `FAILED` |
| `success` | Boolean | Não | `false` se a instrução foi rejeitada de imediato |
| `reason` | String | Se `success=false` | Motivo da rejeição |

### 3.3 `POST /payments/releases` — Libertar Fundos

**Request** (idêntico em estrutura ao depósito, excepto o endpoint):

```json
{
  "partnerId": "uuid-do-parceiro",
  "paymentInstructionId": "uuid-da-instrucao-arkhe",
  "transactionId": "uuid-do-escrow",
  "amountMinor": "25000000",
  "currency": "AOA",
  "idempotencyKey": "uuid-para-idempotencia",
  "providerReference": "PSP_DEP_20260701_ABC123"
}
```

**Notas importantes:**
- O `providerReference` aqui é o mesmo que o PSP devolveu no passo de depósito — identifica a transação original no PSP.
- O PSP deve **transferir os fundos da conta de custódia para a conta do vendedor**.
- A resposta segue o mesmo formato do depósito.

### 3.4 `POST /payments/refunds` — Reembolsar Fundos

**Request** (idêntico em estrutura, excepto o endpoint):

```json
{
  "partnerId": "uuid-do-parceiro",
  "paymentInstructionId": "uuid-da-instrucao-arkhe",
  "transactionId": "uuid-do-escrow",
  "amountMinor": "25000000",
  "currency": "AOA",
  "idempotencyKey": "uuid-para-idempotencia",
  "providerReference": "PSP_DEP_20260701_ABC123"
}
```

**Notas:**
- O PSP deve **devolver os fundos da conta de custódia para a conta do comprador original**.
- O montante pode ser parcial (menor que o depósito original) em caso de reembolso parcial.

### 3.5 `GET /payments/status` — Consultar Estado

**Request (Arkhe → PSP):**

```
GET /payments/status?partnerId=<UUID>&providerCode=<CODE>&transactionId=<UUID>&instructionType=DEPOSIT&providerReference=PSP_REF&paymentInstructionId=<UUID>&idempotencyKey=<UUID>
```

**Response esperada (PSP → Arkhe, HTTP 200):**

```json
{
  "providerReference": "PSP_DEP_20260701_ABC123",
  "status": "SUCCEEDED",
  "amountMinor": "25000000",
  "currency": "AOA",
  "reason": "Fundos depositados com sucesso"
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `providerReference` | String | Sim | Referência do PSP |
| `status` | String | Sim | `SUCCEEDED` · `FAILED` · `PROCESSING` · `NOT_FOUND` · `UNKNOWN` |
| `amountMinor` | String | Não | Montante em unidades menores |
| `currency` | String (3 chars) | Não | Código ISO 4217 |
| `reason` | String | Não | Detalhe adicional (motivo de falha, etc.) |

### 3.6 Mapeamento de Estados

| Estado no PSP | Significado | Ação do Arkhe |
|--------------|-------------|---------------|
| `PROCESSING` / `PENDING` / `IN_PROGRESS` | Instrução recebida, pendente de processamento | Aguarda webhook de confirmação |
| `SUCCEEDED` / `SUCCESS` / `PAID` / `COMPLETED` | Instrução executada com sucesso | Avança o escrow para o próximo estado |
| `FAILED` / `REJECTED` / `DECLINED` / `CANCELLED` | Instrução falhou | Marca como FAILED, escrow pode ser cancelado |
| `NOT_FOUND` / `MISSING` | Instrução não encontrada no PSP | Reprovidencia (pode ser erro de referência) |
| `UNKNOWN` | Estado indeterminado | Worker de reconciliação tenta resolver |

---

## 4. Contrato de Webhooks — Eventos que o PSP envia ao Arkhe

Quando o PSP processa uma instrução financeira (depósito, libertação, reembolso) e o estado muda, **o PSP deve notificar o Arkhe** via webhook. O Arkhe expõe um único endpoint para receber todos os eventos de provedores.

### 4.1 Endpoint

```
POST /api/v1/webhooks/providers/:providerCode
```

Onde `:providerCode` é o código do PSP (ex.: `bfa`, `bai`, `sandbox_psp`).

### 4.2 Eventos

| Evento | `eventType` | Quando Disparar |
|--------|-------------|-----------------|
| Depósito confirmado | `payment.deposit.confirmed` | O comprador depositou os fundos na conta de custódia |
| Libertação confirmada | `payment.release.confirmed` | Os fundos foram libertados para o vendedor |
| Reembolso confirmado | `payment.refund.confirmed` | Os fundos foram devolvidos ao comprador |
| Instrução falhou | `payment.instruction.failed` | Qualquer instrução (depósito, release, refund) falhou definitivamente |
| Instrução em processamento | `payment.instruction.processing` | Atualização de estado intermédio (opcional) |

### 4.3 Schema Completo do Payload

```json
{
  "providerEventId": "evt_20260701_ABC123",
  "providerCode": "BFA_PSP",
  "partnerId": "123e4567-e89b-12d3-a456-426614174000",
  "eventType": "payment.deposit.confirmed",
  "transactionId": "123e4567-e89b-12d3-a456-426614174001",
  "paymentInstructionId": "123e4567-e89b-12d3-a456-426614174002",
  "instructionType": "DEPOSIT",
  "instructionStatus": "SUCCEEDED",
  "providerReference": "PSP_DEP_20260701_ABC123",
  "amountMinor": "25000000",
  "currency": "AOA",
  "occurredAt": "2026-07-01T12:30:45.000Z",
  "reason": "Depósito confirmado pelo executor",
  "metadata": {
    "providerAmountMinor": "25000000",
    "providerCurrency": "AOA"
  }
}
```

### 4.4 Descrição dos Campos

| Campo | Tipo | Obrigatório | Validação | Descrição |
|-------|------|-------------|-----------|-----------|
| `providerEventId` | String | Sim | 3-160 chars | ID único do evento no PSP (usado para idempotência) |
| `providerCode` | String | Sim | 2-80 chars, `^[A-Z0-9][A-Z0-9-_]*$` | Código do PSP (ex.: `BFA_PSP`, `SANDBOX_PSP`) |
| `partnerId` | UUID v4 | Sim | — | ID do parceiro Arkhe a quem este evento pertence |
| `eventType` | String | Sim | 3-120 chars | Tipo de evento (ver tabela acima) |
| `transactionId` | UUID v4 | Sim | — | ID do escrow no Arkhe |
| `paymentInstructionId` | UUID v4 | Sim | — | ID da payment instruction no Arkhe |
| `instructionType` | Enum | Sim | `DEPOSIT` · `RELEASE` · `REFUND` | Tipo de instrução financeira |
| `instructionStatus` | Enum | Sim | `SUCCEEDED` · `FAILED` · `PROCESSING` · `UNKNOWN` | Novo estado da instrução |
| `providerReference` | String | Não | 3-160 chars | Referência interna do PSP |
| `amountMinor` | String | Sim | `^[1-9][0-9]{0,17}$\|^0$` | Montante em unidades menores |
| `currency` | String | Sim | `^[A-Z]{3}$` | Código ISO 4217 |
| `occurredAt` | ISO 8601 | Sim | — | Timestamp do momento em que o evento ocorreu no PSP |
| `reason` | String | Não | Máx. 512 chars | Motivo (obrigatório se `instructionStatus = FAILED`) |
| `metadata` | Objeto | Não | — | Dados adicionais do PSP (não validados pelo Arkhe) |

### 4.5 Exemplos por Tipo de Evento

**Depósito confirmado:**

```json
{
  "providerEventId": "evt_dep_001",
  "providerCode": "BFA_PSP",
  "partnerId": "123e4567-e89b-12d3-a456-426614174000",
  "eventType": "payment.deposit.confirmed",
  "transactionId": "123e4567-e89b-12d3-a456-426614174001",
  "paymentInstructionId": "123e4567-e89b-12d3-a456-426614174002",
  "instructionType": "DEPOSIT",
  "instructionStatus": "SUCCEEDED",
  "providerReference": "BFA_REF_001",
  "amountMinor": "25000000",
  "currency": "AOA",
  "occurredAt": "2026-07-01T12:30:45.000Z"
}
```

**Libertação confirmada:**

```json
{
  "providerEventId": "evt_rel_001",
  "providerCode": "BFA_PSP",
  "partnerId": "123e4567-e89b-12d3-a456-426614174000",
  "eventType": "payment.release.confirmed",
  "transactionId": "123e4567-e89b-12d3-a456-426614174001",
  "paymentInstructionId": "123e4567-e89b-12d3-a456-426614174003",
  "instructionType": "RELEASE",
  "instructionStatus": "SUCCEEDED",
  "providerReference": "BFA_REF_001",
  "amountMinor": "25000000",
  "currency": "AOA",
  "occurredAt": "2026-07-01T14:00:00.000Z"
}
```

**Instrução falhou:**

```json
{
  "providerEventId": "evt_fail_001",
  "providerCode": "BFA_PSP",
  "partnerId": "123e4567-e89b-12d3-a456-426614174000",
  "eventType": "payment.instruction.failed",
  "transactionId": "123e4567-e89b-12d3-a456-426614174001",
  "paymentInstructionId": "123e4567-e89b-12d3-a456-426614174003",
  "instructionType": "RELEASE",
  "instructionStatus": "FAILED",
  "providerReference": "BFA_REF_001",
  "amountMinor": "25000000",
  "currency": "AOA",
  "occurredAt": "2026-07-01T14:05:00.000Z",
  "reason": "Saldo insuficiente na conta de custódia"
}
```

### 4.6 Validações do Arkhe ao Receber o Webhook

Quando o Arkhe recebe o webhook, faz as seguintes validações (por ordem):

1. **Headers obrigatórios** — `x-provider-event-id`, `x-provider-signature`, `x-provider-timestamp`, `x-partner-id`.
2. **Assinatura HMAC** — verificar que a assinatura corresponde ao segredo partilhado.
3. **Timestamp** — dentro da janela de tolerância (300s por defeito, configurável).
4. **providerEventId único** — idempotência: eventos duplicados são ignorados silenciosamente.
5. **Validação de contrato** — o `paymentInstructionId`, `transactionId`, `instructionType`, `amountMinor`, `currency` e `providerReference` do webhook devem corresponder exatamente aos valores da instrução pendente.
6. **Processamento transacional** — o evento é processado numa transação serializável da base de dados.

---

## 5. Autenticação e Assinatura HMAC

Toda a comunicação entre o Arkhe e o PSP (tanto os requests do Arkhe para o PSP, como os webhooks do PSP para o Arkhe) é assinada com **HMAC-SHA256**.

### 5.1 Como o PSP recebe o segredo partilhado

Durante o onboarding, a equipa Arkhe fornece ao PSP:

- **`webhookSecret`** — segredo HMAC partilhado. O PSP usa este segredo para **verificar** as assinaturas dos requests do Arkhe e para **assinar** os webhooks que envia ao Arkhe.
- **`providerCode`** — código único do PSP no registry (ex.: `BFA_PSP`).

> ⚠️ O segredo é cifrado em repouso no Arkhe usando `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY`. Deve ser partilhado por canal seguro (nunca por email não encriptado).

### 5.2 Cálculo da Assinatura (PSP ao assinar webhooks para o Arkhe)

O PSP assina cada webhook com:

```
signingString = timestamp + "." + rawBody
signature = HMAC-SHA256(signingString, webhookSecret)
```

Onde:
- `timestamp` = Unix timestamp em segundos (ex.: `1700000000`)
- `.` = caractere ponto literal
- `rawBody` = corpo JSON exato do webhook (sem pretty-print, sem espaços extra, sem newline no final)

**Headers que o PSP deve incluir:**

| Header | Exemplo | Obrigatório |
|--------|---------|-------------|
| `x-provider-signature` | `v1=a1b2c3d4e5f6...` | Sim |
| `x-provider-timestamp` | `1700000000` | Sim |
| `x-provider-event-id` | `evt_20260701_001` | Sim |
| `x-partner-id` | `uuid-do-parceiro` | Sim |
| `content-type` | `application/json` | Sim |

### 5.3 Cálculo da Assinatura (Arkhe ao fazer requests ao PSP)

O Arkhe assina cada request que envia ao PSP com o mesmo mecanismo:

```
signingString = timestamp + "." + body
signature = HMAC-SHA256(signingString, webhookSecret)
signatureHeader = "v1=" + signature
```

**Headers que o PSP deve validar nos requests recebidos do Arkhe:**

| Header | Exemplo | Descrição |
|--------|---------|-----------|
| `x-arkhe-timestamp` | `1700000000` | Timestamp Unix do momento do pedido |
| `x-arkhe-signature` | `v1=a1b2c3d4...` | Assinatura HMAC-SHA256 |

O PSP deve:
1. Rejeitar timestamps com mais de 300 segundos de diferença (configurável).
2. Comparar as assinaturas com `timingSafeEqual` (constante em tempo) para evitar timing attacks.

### 5.4 Exemplo em Bash (usando openssl)

```bash
#!/bin/bash
# Gerar assinatura HMAC-SHA256 para um webhook

SECRET="segredo_partilhado_fornecido_pela_arkhe"
TIMESTAMP=$(date +%s)
PAYLOAD='{"providerEventId":"evt_001","providerCode":"BFA_PSP","partnerId":"uuid-do-parceiro","eventType":"payment.deposit.confirmed","transactionId":"uuid-do-escrow","paymentInstructionId":"uuid-da-instrucao","instructionType":"DEPOSIT","instructionStatus":"SUCCEEDED","providerReference":"BFA_REF_001","amountMinor":"25000000","currency":"AOA","occurredAt":"2026-07-01T12:30:45.000Z"}'

# Construir signing string
SIGNING_STRING="${TIMESTAMP}.${PAYLOAD}"

# Calcular HMAC-SHA256
SIGNATURE=$(printf '%s' "$SIGNING_STRING" | openssl dgst -sha256 -hmac "$SECRET" -hex | awk '{print $2}')

echo "Timestamp: $TIMESTAMP"
echo "Signature: v1=${SIGNATURE}"

# Enviar webhook
curl -X POST https://arkhe-staging.io/api/v1/webhooks/providers/bfa \
  -H "Content-Type: application/json" \
  -H "x-provider-signature: v1=${SIGNATURE}" \
  -H "x-provider-timestamp: ${TIMESTAMP}" \
  -H "x-provider-event-id: evt_001" \
  -H "x-partner-id: uuid-do-parceiro" \
  -d "$PAYLOAD"
```

### 5.5 Exemplo em Node.js

```typescript
import { createHmac, timingSafeEqual } from 'crypto';

// ── Assinar um webhook (PSP → Arkhe) ──────────────────────────
function signWebhook(secret: string, timestamp: string, body: string): string {
  const signingString = `${timestamp}.${body}`;
  const hash = createHmac('sha256', secret)
    .update(signingString)
    .digest('hex');
  return `v1=${hash}`;
}

// ── Verificar assinatura de um request (Arkhe → PSP) ──────────
function verifySignature(
  secret: string,
  timestamp: string,
  body: string,
  signatureHeader: string,
): boolean {
  const received = signatureHeader.replace(/^v1=/i, '').toLowerCase();
  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${body}`)
    .digest('hex');

  const receivedBuffer = Buffer.from(received, 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');

  if (receivedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(receivedBuffer, expectedBuffer);
}

// ── Validar timestamp ─────────────────────────────────────────
function isTimestampValid(timestampSeconds: number, toleranceSeconds = 300): boolean {
  const now = Math.floor(Date.now() / 1000);
  return Math.abs(now - timestampSeconds) <= toleranceSeconds;
}

// Exemplo de uso
const SECRET = 'segredo_fornecido_pela_arkhe';
const timestamp = String(Math.floor(Date.now() / 1000));
const payload = JSON.stringify({
  providerEventId: 'evt_001',
  providerCode: 'BFA_PSP',
  // ...
});

const signature = signWebhook(SECRET, timestamp, payload);
console.log('x-provider-signature:', signature);
console.log('x-provider-timestamp:', timestamp);
```

---

## 6. Fluxo de Vida de um Pagamento

### 6.1 Depósito

```
1. PARCEIRO cria escrow → PENDING_DEPOSIT
2. ARKHE gera PAYMENT_INSTRUCTION (type=DEPOSIT, status=PENDING)
3. ARKHE chama PSP.createPaymentInstruction()
   └→ PSP deve devolver { providerReference, status: 'PROCESSING' | 'SUCCEEDED' | 'FAILED' }
4. PSP processa o depósito (fora do Arkhe — o comprador faz transferência, etc.)
5. PSP envia webhook para POST /api/v1/webhooks/providers/:code
   └→ eventType: "payment.deposit.confirmed"
   └→ instructionStatus: "SUCCEEDED"
6. ARKHE valida webhook e transita escrow para FUNDS_SECURED
```

### 6.2 Libertação

```
1. PARCEIRO faz POST /api/v1/escrows/:id/request-release
2. ARKHE valida condições e gera PAYMENT_INSTRUCTION (type=RELEASE, status=PENDING)
3. ARKHE chama PSP.releasePayment()
   └→ PSP deve devolver { providerReference, status: 'PROCESSING' }
4. PSP processa a libertação (transferência da custódia para o vendedor)
5. PSP envia webhook para POST /api/v1/webhooks/providers/:code
   └→ eventType: "payment.release.confirmed"
   └→ instructionStatus: "SUCCEEDED"
6. ARKHE valida webhook e transita escrow para RELEASED
```

### 6.3 Reembolso

```
1. (Condição de reembolso ativada — escrow expirado, parceiro cancela, etc.)
2. ARKHE gera PAYMENT_INSTRUCTION (type=REFUND, status=PENDING)
3. ARKHE chama PSP.refundPayment()
   └→ PSP deve devolver { providerReference, status: 'PROCESSING' }
4. PSP processa o reembolso (devolução da custódia ao comprador)
5. PSP envia webhook para POST /api/v1/webhooks/providers/:code
   └→ eventType: "payment.refund.confirmed"
   └→ instructionStatus: "SUCCEEDED"
6. ARKHE valida webhook e transita escrow para REFUNDED
```

---

## 7. Exemplo de Fluxo Completo com curl

Este exemplo demonstra o ciclo completo usando o **sandbox PSP** (`SANDBOX_PSP`) como referência. O sandbox está incluído no Arkhe e permite testar sem um PSP real.

### 7.1 Pré-requisitos

```bash
# Credenciais de parceiro (fornecidas pela equipa Arkhe)
PARTNER_ID="uuid-do-parceiro"
API_KEY="arkhe_live_abc123_def456"
BASE_URL="http://localhost:3000"

# Webhook secret do sandbox (valor configurado no .env)
SANDBOX_SECRET="sandbox_webhook_secret"
```

### 7.2 Criar Escrow (pelo parceiro)

```bash
curl -s -X POST "${BASE_URL}/api/v1/escrows" \
  -H "Content-Type: application/json" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "externalReference": "demo_psp_flow",
    "amountMinor": "5000000",
    "currency": "AOA",
    "buyerReference": "comprador_001",
    "sellerReference": "vendedor_001",
    "description": "Fluxo de demonstração PSP",
    "providerCode": "SANDBOX_PSP"
  }' | jq .

# Guardar o escrow ID
ESCROW_ID=$(curl -s ... | jq -r '.id')
```

### 7.3 Simular o Depósito (PSP envia webhook ao Arkhe)

```bash
# Obter a payment instruction de depósito do escrow
PI_ID=$(curl -s "${BASE_URL}/api/v1/escrows/${ESCROW_ID}" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" | jq -r '.paymentInstructions[] | select(.type == "DEPOSIT") | .id')

# Construir o webhook de confirmação de depósito
TIMESTAMP=$(date +%s)
PAYLOAD=$(cat <<EOF | tr -d '\n'
{
  "providerEventId": "evt_dep_$(date +%s)",
  "providerCode": "SANDBOX_PSP",
  "partnerId": "${PARTNER_ID}",
  "eventType": "payment.deposit.confirmed",
  "transactionId": "${ESCROW_ID}",
  "paymentInstructionId": "${PI_ID}",
  "instructionType": "DEPOSIT",
  "instructionStatus": "SUCCEEDED",
  "providerReference": "PSP_REF_DEP_001",
  "amountMinor": "5000000",
  "currency": "AOA",
  "occurredAt": "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)",
  "reason": "Depósito confirmado com sucesso"
}
EOF
)

# Calcular assinatura HMAC
SIGNING_STRING="${TIMESTAMP}.${PAYLOAD}"
SIGNATURE=$(printf '%s' "$SIGNING_STRING" | openssl dgst -sha256 -hmac "$SANDBOX_SECRET" -hex | awk '{print $2}')

# Enviar webhook (PSP → Arkhe)
curl -X POST "${BASE_URL}/api/v1/webhooks/providers/sandbox" \
  -H "Content-Type: application/json" \
  -H "x-provider-signature: v1=${SIGNATURE}" \
  -H "x-provider-timestamp: ${TIMESTAMP}" \
  -H "x-provider-event-id: evt_dep_$(date +%s)" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -d "$PAYLOAD" | jq .
```

### 7.4 Verificar que o Escrow Avançou

```bash
curl -s "${BASE_URL}/api/v1/escrows/${ESCROW_ID}" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" | jq '.status'
# Esperado: "FUNDS_SECURED"
```

### 7.5 Simular a Libertação

```bash
# 1. Parceiro marca como disponível para entrega
curl -s -X POST "${BASE_URL}/api/v1/escrows/${ESCROW_ID}/mark-dispatched" \
  -H "Content-Type: application/json" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" | jq '.status'
# Esperado: "INSPECTION_WINDOW"

# 2. Parceiro solicita release (após inspeção)
curl -s -X POST "${BASE_URL}/api/v1/escrows/${ESCROW_ID}/request-release" \
  -H "Content-Type: application/json" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" | jq '.status'
# Esperado: "RELEASE_PENDING" ou "FUNDS_SECURED" (se ainda não libertou)

# 3. Obter a payment instruction de release
PI_RELEASE_ID=$(curl -s "${BASE_URL}/api/v1/escrows/${ESCROW_ID}" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" | jq -r '.paymentInstructions[] | select(.type == "RELEASE") | .id')

# 4. PSP envia webhook de confirmação de release
TIMESTAMP=$(date +%s)
PAYLOAD_RELEASE=$(cat <<EOF | tr -d '\n'
{
  "providerEventId": "evt_rel_$(date +%s)",
  "providerCode": "SANDBOX_PSP",
  "partnerId": "${PARTNER_ID}",
  "eventType": "payment.release.confirmed",
  "transactionId": "${ESCROW_ID}",
  "paymentInstructionId": "${PI_RELEASE_ID}",
  "instructionType": "RELEASE",
  "instructionStatus": "SUCCEEDED",
  "providerReference": "PSP_REF_REL_001",
  "amountMinor": "5000000",
  "currency": "AOA",
  "occurredAt": "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)",
  "reason": "Libertação confirmada com sucesso"
}
EOF
)

SIGNING_RELEASE="${TIMESTAMP}.${PAYLOAD_RELEASE}"
SIGNATURE_RELEASE=$(printf '%s' "$SIGNING_RELEASE" | openssl dgst -sha256 -hmac "$SANDBOX_SECRET" -hex | awk '{print $2}')

curl -X POST "${BASE_URL}/api/v1/webhooks/providers/sandbox" \
  -H "Content-Type: application/json" \
  -H "x-provider-signature: v1=${SIGNATURE_RELEASE}" \
  -H "x-provider-timestamp: ${TIMESTAMP}" \
  -H "x-provider-event-id: evt_rel_$(date +%s)" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -d "$PAYLOAD_RELEASE" | jq .

# 5. Verificar estado final
curl -s "${BASE_URL}/api/v1/escrows/${ESCROW_ID}" \
  -H "x-partner-id: ${PARTNER_ID}" \
  -H "x-api-key: ${API_KEY}" | jq '.status'
# Esperado: "RELEASED"
```

---

## 8. Exemplo de Implementação TypeScript

Este é o código de referência para implementares o adapter do teu PSP. Baseia-te no `SandboxPspAdapter` e no `RealPspHttpAdapter` existentes no código-fonte do Arkhe.

```typescript
import { createHmac, timingSafeEqual } from 'crypto';

// ── Types (definidos no Arkhe — deves implementar o equivalente no teu lado) ──

type PaymentInstructionKind = 'DEPOSIT' | 'RELEASE' | 'REFUND';

type PSPCommandInput = {
  partnerId: string;
  paymentInstructionId: string;
  transactionId: string;
  amountMinor: string;    // em unidades menores (BigInt serializado)
  currency: string;       // ISO 4217
  idempotencyKey: string;
  providerReference?: string;
};

type PSPCommandResult = {
  success: boolean;
  providerReference: string;
  status: 'PROCESSING' | 'SUCCEEDED' | 'FAILED';
  reason?: string;
};

type PSPWebhookPayload = {
  providerEventId: string;
  providerCode: string;
  partnerId: string;
  eventType: string;
  transactionId: string;
  paymentInstructionId: string;
  instructionType: PaymentInstructionKind;
  instructionStatus: 'SUCCEEDED' | 'FAILED' | 'PROCESSING' | 'UNKNOWN';
  providerReference?: string;
  amountMinor: string;
  currency: string;
  occurredAt: string;     // ISO 8601
  reason?: string;
  metadata?: Record<string, unknown>;
};

// ── Funções de assinatura HMAC (devem estar no teu lado) ──

function signPayload(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${body}`)
    .digest('hex');
}

function verifyArkheSignature(
  secret: string,
  timestamp: string,
  body: string,
  signatureHeader: string,
): boolean {
  const received = signatureHeader.replace(/^v1=/i, '').toLowerCase();
  const expected = signPayload(secret, timestamp, body);

  const recvBuf = Buffer.from(received, 'hex');
  const expBuf = Buffer.from(expected, 'hex');

  if (recvBuf.length !== expBuf.length) return false;
  return timingSafeEqual(recvBuf, expBuf);
}

function isTimestampValid(timestampSec: number, toleranceSec = 300): boolean {
  return Math.abs(Math.floor(Date.now() / 1000) - timestampSec) <= toleranceSec;
}

// ── Exemplo de endpoint: POST /payments/deposit-intents ──

async function handleDepositIntent(request: Request): Promise<Response> {
  // 1. Extrair headers
  const timestamp = request.headers.get('x-arkhe-timestamp');
  const signature = request.headers.get('x-arkhe-signature');
  const body = await request.text();

  // 2. Validar timestamp
  if (!timestamp || !isTimestampValid(Number(timestamp))) {
    return Response.json({ success: false, reason: 'TIMESTAMP_INVALIDO' }, { status: 401 });
  }

  // 3. Validar assinatura
  const secret = getHmacSecret(); // obtido durante onboarding
  if (!signature || !verifyArkheSignature(secret, timestamp, body, signature)) {
    return Response.json({ success: false, reason: 'ASSINATURA_INVALIDA' }, { status: 401 });
  }

  // 4. Parse do body
  const input: PSPCommandInput = JSON.parse(body);

  // 5. Verificar idempotência
  const existing = await findByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    return Response.json(existing);
  }

  // 6. Executar depósito (lógica interna do PSP)
  const providerRef = await executeDeposit(input);

  // 7. Persistir resultado
  const result: PSPCommandResult = {
    success: true,
    providerReference: providerRef,
    status: 'PROCESSING',
  };
  await saveIdempotencyKey(input.idempotencyKey, result);

  return Response.json(result, { status: 200 });
}

// ── Exemplo de envio de webhook (PSP → Arkhe) ──

async function sendWebhookToArkhe(
  webhookUrl: string,
  secret: string,
  payload: PSPWebhookPayload,
): Promise<void> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify(payload);
  const signature = signPayload(secret, timestamp, body);

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-provider-signature': `v1=${signature}`,
      'x-provider-timestamp': timestamp,
      'x-provider-event-id': payload.providerEventId,
      'x-partner-id': payload.partnerId,
    },
    body,
  });

  if (!response.ok) {
    // Re-queue para retry (o Arkhe aceita eventos duplicados
    // silenciosamente por idempotência — podes reenviar seguro)
    throw new Error(`Falha ao enviar webhook: HTTP ${response.status}`);
  }
}
```

---

## 9. Configuração do Provedor no Arkhe

### 9.1 Registry de Provedores

O Arkhe usa um registry onde cada PSP se regista com um código único. Para adicionar o teu PSP:

**Ficheiro:** `src/modules/payments/payments.module.ts` (ou similar)

```typescript
// Exemplo de registo de um novo PSP
@Module({
  providers: [
    {
      provide: 'PAYMENT_PROVIDER_ADAPTER',
      useFactory: (configService: ConfigService, secretsProvider: SecretsProvider) => {
        const adapter = new MeuPspHttpAdapter(configService, secretsProvider);
        if (adapter.isEnabled()) {
          return adapter;
        }
        return null;
      },
      inject: [ConfigService, SECRETS_PROVIDER_TOKEN],
    },
  ],
})
export class PaymentsModule {}
```

### 9.2 Variáveis de Ambiente

Para configurar o teu PSP no Arkhe, a equipa Arkhe define no `.env.staging` (ou `.env.production`):

```bash
# Código do provedor (ex.: BFA_PSP, BAI_PSP, MEUBANCO_PSP)
REAL_PSP_PROVIDER_CODE=BFA_PSP

# Ativar/desativar o provedor
REAL_PSP_ENABLED=true

# URL base da API do PSP
REAL_PSP_BASE_URL=https://api.psp.ao/v1

# Token de API (se o PSP exigir autenticação Bearer)
REAL_PSP_API_TOKEN=token_opcional

# Segredo HMAC partilhado
REAL_PSP_HMAC_SECRET=segredo_fornecido_durante_onboarding

# Timeout para requests ao PSP (ms)
REAL_PSP_TIMEOUT_MS=8000
```

### 9.3 Webhook Secret para o Provedor

O segredo que o PSP usa para assinar webhooks é configurado no Arkhe como:

```bash
# Nome do segredo (se usar Secrets Provider como Vault/KMS)
WEBHOOK_PROVIDER_BFA_PSP_SECRET_NAME=arkhe/staging/webhooks/bfa-psp

# OU valor direto (apenas para dev/staging sem KMS)
WEBHOOK_PROVIDER_BFA_PSP_SECRET=segredo_partilhado_com_o_psp
```

---

## 10. Checklist de Integração

Antes de declarar a integração como pronta, confirmar:

### 10.1 API do PSP (Arkhe → PSP)

- [ ] `POST /payments/deposit-intents` implementado (cria intenção de depósito)
- [ ] `POST /payments/releases` implementado (liberta fundos para o vendedor)
- [ ] `POST /payments/refunds` implementado (devolve fundos ao comprador)
- [ ] `GET /payments/status` implementado (consulta estado de instrução)
- [ ] Idempotência implementada (mesmo `idempotencyKey` → mesmo resultado)
- [ ] Validação de assinatura HMAC nos requests recebidos (headers `x-arkhe-timestamp` e `x-arkhe-signature`)
- [ ] Validação de timestamp (rejeitar fora da janela de tolerância)
- [ ] Timeout configurado (o Arkhe aguarda até 8s por defeito)
- [ ] Códigos de erro mapeados corretamente (ver tabela de estados)

### 10.2 Webhooks (PSP → Arkhe)

- [ ] `POST /api/v1/webhooks/providers/:code` — endpoint configurado para receber eventos
- [ ] Webhooks assinados com HMAC-SHA256 (header `x-provider-signature`)
- [ ] Headers `x-provider-timestamp`, `x-provider-event-id` e `x-partner-id` incluídos
- [ ] Payload sem pretty-print (JSON compacto, sem newlines extra)
- [ ] Evento `payment.deposit.confirmed` implementado
- [ ] Evento `payment.release.confirmed` implementado
- [ ] Evento `payment.refund.confirmed` implementado
- [ ] Evento `payment.instruction.failed` implementado (com `reason` preenchido)
- [ ] `providerEventId` único (o Arkhe rejeita duplicados por idempotência)

### 10.3 Testes

- [ ] Fluxo completo de depósito testado (criação → webhook → FUNDS_SECURED)
- [ ] Fluxo completo de release testado (request-release → webhook → RELEASED)
- [ ] Fluxo de falha testado (webhook com `instructionStatus = FAILED`)
- [ ] Assinatura HMAC inválida é rejeitada (HTTP 401)
- [ ] Timestamp expirado é rejeitado (HTTP 401)
- [ ] Evento duplicado é ignorado (idempotência — HTTP 200 com `ignored: true`)
- [ ] Verificação de webhook com `scripts/verify-webhook-signature.sh`

---

## 11. Resolução de Problemas Comuns

### 11.1 "O Arkhe rejeita o meu webhook com 401"

**Causas prováveis:**
1. Assinatura HMAC incorreta.
2. Timestamp fora da janela de tolerância (300s por defeito).
3. Header `x-provider-event-id` ausente ou vazio.
4. Header `x-partner-id` ausente ou não é um UUID válido.

**Diagnóstico:**
```bash
# Usar o script de verificação para debug
bash scripts/verify-webhook-signature.sh \
  "<TEU_SECRET>" \
  "<TIMESTAMP>" \
  "<SUA_ASSINATURA>" \
  payload.json

# Verificar logs do servidor (se tiveres acesso)
docker compose -f docker-compose.staging.yml logs app | grep -i "webhook\|401\|assinatura"
```

### 11.2 "Recebi o mesmo pedido de depósito duas vezes"

O Arkhe usa idempotência — se o teu PSP receber o mesmo `idempotencyKey` novamente, deves:
1. Verificar se já processaste este `idempotencyKey`.
2. Se sim, retornar o mesmo `providerReference` e `status` que da primeira vez.
3. Se não, processar normalmente e guardar o resultado associado à key.

### 11.3 "O Arkhe não está a enviar instruções para o meu PSP"

**Verificar:**
1. O `providerCode` está correto no registry? (deve ser exatamente o mesmo que o parceiro usa no campo `providerCode` do escrow).
2. O PSP está ativo (`REAL_PSP_ENABLED=true`)?
3. O `REAL_PSP_BASE_URL` está acessível a partir da rede do Arkhe?
4. Os firewalls permitem tráfego entre o Arkhe e o PSP?

### 11.4 "O webhook que enviei foi rejeitado por divergência de contrato"

O Arkhe valida que os campos do webhook correspondem exatamente aos valores da instrução pendente:

- `paymentInstructionId` deve existir e estar em estado pendente.
- `transactionId`, `instructionType`, `amountMinor`, `currency` e `providerReference` devem corresponder.
- Se houver divergência, o webhook é rejeitado com HTTP 401 e um evento de segurança é registado.

**Solução:** Confirmar que estes campos no payload do webhook correspondem exatamente aos valores que o Arkhe enviou no request original.

---

## Anexo: Referência Rápida de Headers

| Header | Direção | Formato | Obrigatório |
|--------|---------|---------|-------------|
| `x-arkhe-timestamp` | Arkhe → PSP | Unix timestamp (segundos) | Sim |
| `x-arkhe-signature` | Arkhe → PSP | `v1=<hex>` | Sim |
| `authorization` | Arkhe → PSP | `Bearer <token>` | Não (se configurado) |
| `x-provider-signature` | PSP → Arkhe | `v1=<hex>` | Sim |
| `x-provider-timestamp` | PSP → Arkhe | Unix timestamp (segundos) | Sim |
| `x-provider-event-id` | PSP → Arkhe | String (3-160 chars) | Sim |
| `x-partner-id` | Ambos | UUID v4 | Sim |
| `content-type` | Ambos | `application/json` | Sim |

---

> **Próximos passos:** Após implementares a integração, contacta a equipa Arkhe em `partners@arkhe.co.ao` para agendar testes conjuntos no ambiente de staging.
