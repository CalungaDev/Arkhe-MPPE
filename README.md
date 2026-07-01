# Arkhe Core

**Orquestração de Escrow Não-Custodial para Mercados Digitais**

--- 

## Sobre o Produto

### O Problema

Em transações entre compradores e vendedores que não se conhecem — marketplaces,
plataformas de serviços, comércio electrónico —, o risco de contraparte é o maior
bloqueador. O comprador tem medo de pagar e não receber; o vendedor tem medo de
entregar e não receber. Sem um mecanismo de confiança, o mercado não escala.

### A Solução

Arkhe Core é um motor de orquestração de **escrow não-custodial**: uma entidade
neutra que coordena o ciclo de vida da transação — desde a criação do escrow até
à libertação dos fundos — **sem jamais deter o dinheiro**. Quem move os fundos
é sempre um provedor financeiro autorizado e regulado (PSP, banco, fintech).

O Arkhe:

- **Gera instruções de pagamento** (depósito, libertação, reembolso) que o PSP executa
- **Valida webhooks** dos provedores para confirmar eventos financeiros
- **Mantém um livro-razão técnico** com hash chain para cada transação
- **Regista auditoria imutável** com encadeamento criptográfico
- **Isola parceiros** com API keys, HMAC, rate limiting e allowlists de IP
- **Resolve disputas** com fluxo de administração e reembolso

### Diferenciais

| Característica | Arkhe | Alternativas Tradicionais |
|---------------|-------|--------------------------|
| Modelo | Não-custodial (sem licença financeira) | Custodial (exigem licença) |
| Ledger | Hash chain SHA-256 auditável | Registo contabilístico simples |
| Provedores | Múltiplos PSPs por parceiro | Um único provedor |
| Isolamento | Multi-tenant com isolamento por parceiro | Geralmente partilhado |
| Integração | API-first com SDK TypeScript | Interfaces proprietárias |
| Audit trail | Imutável com verificação de integridade | Mutável sem verificação |

### Quem Usa

- **Marketplaces** que querem proteger compradores e vendedores
- **Fintechs** que precisam de orquestração de pagamentos sem licença própria
- **Plataformas de serviços** com pagamento contra entrega
- **Empresas de logística** que gerem pagamentos de fornecedores

### Como Funciona (Visão Conceptual)

```mermaid
sequenceDiagram
    participant P as Parceiro (API)
    participant A as Arkhe Core
    participant PSP as Provedor Financeiro

    P->>A: Criar escrow (valor, comprador, vendedor)
    A->>A: Gerar instrução de depósito
    A->>PSP: Solicitar depósito
    PSP->>A: Webhook: depósito confirmado
    A->>A: Avançar para FUNDS_SECURED
    P->>A: Marcar entrega
    P->>A: Solicitar libertação
    A->>PSP: Instrução de release
    PSP->>A: Webhook: release confirmado
    A->>A: Avançar para COMPLETED
    A->>A: Registrar no ledger + auditoria
```

---

## Stack Tecnológica

| Camada       | Tecnologia                  |
|-------------|-----------------------------|
| Framework   | NestJS 10 + TypeScript      |
| ORM         | Prisma 6                    |
| Database    | PostgreSQL 16               |
| Cache       | Redis 7                     |
| Scheduing   | @nestjs/schedule (cron)     |
| API Docs    | Swagger / Scalar            |
| Rate Limit  | @nestjs/throttler + Redis   |

---

---

## Quick Start (Desenvolvimento Local)

```bash
# 1. Clonar e entrar no projeto
git clone <repo-url> arkhe-core
cd arkhe-core

# 2. Setup automatizado
./setup.sh

# 3. Iniciar servidor de desenvolvimento
npm run start:dev
```

O servidor arranca em `http://localhost:3000`. A página de demonstração interativa
está disponível em `http://localhost:3000/demo/interactive-demo.html`.

### Setup Manual (passo a passo)

```bash
# 1. Configurar ambiente
cp .env.example .env
# Editar .env com os valores adequados (ver secção de Configuração)

# 2. Iniciar dependências (PostgreSQL + Redis)
docker compose up -d postgres redis

# 3. Instalar dependências
npm install

# 4. Gerar cliente Prisma
npx prisma generate

# 5. Aplicar migrações
npx prisma migrate deploy

# 6. Iniciar servidor
npm run start:dev        # com watch (reload automático)
# ou
npm run start:dev:stable # com dev-watch.js (alternativa)
```

### Pré-requisitos

| Recurso      | Versão | Notas |
|-------------|--------|-------|
| Node.js     | 20+    | Obrigatório |
| PostgreSQL  | 16     | Docker recomenado |
| Redis       | 7      | Para rate limiting e throttler storage |
| Docker      | 24+    | Opcional (para PostgreSQL/Redis locais) |
| npm         | 10+    | Incluído com Node.js |

---

## Arquitetura

```
┌─────────────┐     ┌──────────────────┐     ┌────────────┐
│  Parceiro   │────▶│   Arkhe Core     │────▶│ PostgreSQL │
│  (API)      │     │  (NestJS API)    │     │            │
└─────────────┘     │  + Workers       │     └────────────┘
                    │  + SDK            │     ┌────────────┐
┌─────────────┐     │  + Ledger         │────▶│   Redis    │
│  PSP        │────▶│  + Audit          │     │            │
│  (Webhook)  │     └──────────────────┘     └────────────┘
└─────────────┘
```

### Stack
_Consolidada na secção "Sobre o Produto" acima._

| Camada       | Tecnologia                  |
|-------------|-----------------------------|
| Framework   | NestJS 10 + TypeScript      |
| ORM         | Prisma 6                    |
| Database    | PostgreSQL 16               |
| Cache       | Redis 7                     |
| Scheduing   | @nestjs/schedule (cron)     |
| API Docs    | Swagger / Scalar            |
| Rate Limit  | @nestjs/throttler + Redis   |

### Workers (executados internamente com cron)

| Worker                    | Frequência | Função |
|---------------------------|-----------|--------|
| WebhookDispatcherWorker   | 1s        | Despacha eventos de outbox para webhooks dos parceiros |
| InboxRetryWorker          | 1s        | Reprocessa eventos de PSP com falha |
| EscrowInspectionWindowWorker | 1min   | Auto-release após janela de inspeção |
| DepositExpirationWorker   | 1min      | Expira escrows em PENDING_DEPOSIT |
| OperationsMonitoringWorker | 1min     | Avalia thresholds de alerta |
| LedgerIntegrityWorker     | 30min     | Verifica hash chain do ledger |
| AuditExportWorker         | 1min      | Exporta logs de auditoria em lotes assinados |

---

## Estrutura do Projeto

```
├── src/
│   ├── main.ts                  # Bootstrap da aplicação
│   ├── app.module.ts            # Módulo raiz
│   ├── prisma/                  # Serviço Prisma (conexão BD)
│   ├── common/                  # Código partilhado
│   │   ├── decorators/          # Decorators customizados
│   │   ├── guards/              # Guards de autenticação interna
│   │   ├── filters/             # Exception filters globais
│   │   ├── interceptors/        # Logging interceptor
│   │   ├── errors/              # DomainError base
│   │   ├── safety/              # Validações de produção
│   │   ├── secrets/             # Gestão de segredos (local, KMS, Vault, HSM)
│   │   ├── observability/       # Tracing, heartbeat, métricas
│   │   ├── graceful-shutdown/   # Desligamento gracioso
│   │   └── database/            # Utilitários de BD (retry serializável)
│   └── modules/
│       ├── auth/                # Autenticação (API Keys + Admin)
│       ├── partners/            # Gestão de parceiros
│       ├── escrow/              # Motor de escrow (core)
│       │   ├── domain/
│       │   │   ├── state-machine/   # Máquina de estados + guards
│       │   │   ├── entities/        # Entidades de domínio
│       │   │   └── enums/           # Enums de estado
│       │   ├── application/
│       │   │   ├── services/        # Serviços de domínio
│       │   │   └── use-cases/       # Casos de uso
│       │   └── interfaces/
│       │       └── controllers/     # REST controllers
│       ├── webhooks/             # Inbox de PSP + Outbox de parceiro
│       ├── payments/             # Registro de adapters de PSP
│       ├── ledger/               # Livro-razão técnico com hash chain
│       ├── audit/                # Auditoria com hash chain
│       ├── reconciliation/       # Reconciliação de instruções
│       ├── audit-export/         # Exportação de auditoria (WORM)
│       ├── operations/           # Monitorização operacional
│       └── observability/        # Health checks e métricas
├── prisma/
│   ├── schema.prisma             # Schema da base de dados
│   └── migrations/               # Migrações Prisma
├── sdk/                          # TypeScript SDK para parceiros
├── scripts/                      # Scripts operacionais
├── docs/                         # Documentação
│   ├── partners/                 # Guias de integração para parceiros
│   ├── psp/                      # Guias de integração para PSPs
│   └── operations/               # Runbook operacional
└── demo-app/                     # Frontend de demonstração
```

---

## API

### Documentação Interativa

```bash
# Ativar documentação Swagger/Scalar
export ENABLE_API_DOCS=true
npm run start:dev
```

Acessível em `http://localhost:3000/api/v1/docs`.

### Endpoints Principais

| Método | Rota | Descrição |
|--------|------|-----------|
| POST   | `/api/v1/escrows` | Criar novo escrow |
| GET    | `/api/v1/escrows/:id` | Consultar escrow |
| POST   | `/api/v1/escrows/:id/mark-dispatched` | Marcar como expedido |
| POST   | `/api/v1/escrows/:id/mark-delivered` | Marcar como entregue |
| POST   | `/api/v1/escrows/:id/request-release` | Solicitar libertação |
| POST   | `/api/v1/escrows/:id/request-refund` | Solicitar reembolso |
| POST   | `/api/v1/escrows/:id/open-dispute` | Abrir disputa |
| GET    | `/api/v1/escrows/:id/payment-instructions` | Listar instruções de pagamento |
| GET    | `/api/v1/escrows/:id/ledger` | Ver ledger do escrow |
| GET    | `/api/v1/escrows/:id/ledger/verify` | Verificar hash chain do ledger |
| POST   | `/api/v1/webhooks/providers/:provider` | Receber webhook de PSP |
| GET    | `/api/v1/ops/health/live` | Health check (liveness) |
| GET    | `/api/v1/ops/health/ready` | Health check (readiness) |

### Autenticação

- **Parceiros:** API Key via headers `x-partner-id` + `x-api-key` com assinatura HMAC opcional
- **Admin:** Bearer token JWT obtido via `POST /api/v1/admin/auth/login`

### SDK TypeScript

```bash
npm install @arkhe/sdk  # (em breve)
```

Ou importar diretamente do diretório `sdk/`:

```typescript
import { ArkheClient } from './sdk';

const client = new ArkheClient({
  baseUrl: 'https://sandbox.arkhe.io/api/v1',
  partnerId: 'seu-partner-id',
  apiKey: 'sua-api-key',
  signingSecret: 'seu-signing-secret',
});

const escrow = await client.escrows.create({
  amountMinor: '25000000',
  currency: 'AOA',
  buyerReference: 'comprador_001',
  sellerReference: 'vendedor_001',
});
```

---

## Configuração

### Variáveis de Ambiente Essenciais

| Variável | Descrição | Valor Sugerido |
|----------|-----------|----------------|
| `DATABASE_URL` | Conexão PostgreSQL | `postgresql://...` |
| `REDIS_HOST` | Host do Redis | `localhost` |
| `API_KEY_PEPPER` | Pepper para hash de API keys (mín. 32 chars) | `openssl rand -hex 48` |
| `ADMIN_AUTH_USERNAME` | Username admin | `admin` |
| `ADMIN_AUTH_PASSWORD_HASH` | Hash SHA-256 da password admin | gerar com pepper |
| `ADMIN_AUTH_TOKEN_SECRET` | Segredo para assinar JWTs admin (mín. 32 chars) | `openssl rand -hex 48` |
| `OPS_INTERNAL_API_KEY` | Chave para endpoints internos (mín. 24 chars) | `openssl rand -hex 32` |
| `SECRETS_PROVIDER` | Provider de segredos (`local`, `kms`, `vault`, `hsm`) | `local` (dev) |
| `SANDBOX_TOOLS_ENABLED` | Ativar ferramentas sandbox PSP | `true` (dev) |
| `ENABLE_API_DOCS` | Ativar documentação Swagger | `false` (prod) |

Ver ficheiros `.env.example`, `.env.pilot`, `.env.production.example` para a lista completa.

### Ambientes

| Ficheiro | Uso |
|----------|-----|
| `.env.example` | Template de desenvolvimento |
| `.env.pilot` | Configuração para ambiente piloto/staging |
| `.env.staging.example` | Template para staging |
| `.env.production.example` | Template para produção |

---

## Testes

```bash
# Todos os testes
npm test

# Testes unitários apenas
npm run test:unit

# Testes com watch
npm run test:watch

# Compilação TypeScript
npx tsc --noEmit
```

O projeto tem **72+ ficheiros de teste** com cobertura de:
- Máquina de estados do escrow
- Transições de estado e guards de ator
- Serviços de aplicação (escrow, ledger, webhooks)
- Controladores REST
- Guards de autenticação (partner + admin)
- Fluxos E2E completos com mock PSP
- Cenários de falha e concorrência

---

## Documentação

| Recurso | Localização |
|---------|-------------|
| Análise de Prontidão | [`docs/ANALISE_GLOBAL_PRONTIDAO.md`](./docs/ANALISE_GLOBAL_PRONTIDAO.md) |
| Guia de Integração Rápida | [`docs/partners/quickstart.md`](./docs/partners/quickstart.md) |
| Acesso ao Piloto | [`docs/partners/pilot-access.md`](./docs/partners/pilot-access.md) |
| Guia de Integração PSP | [`docs/psp/integration-guide.md`](./docs/psp/integration-guide.md) |
| Runbook Operacional | [`docs/operations/runbook.md`](./docs/operations/runbook.md) |
| Relatório de Testes de Carga | [`docs/operations/load-test-report.md`](./docs/operations/load-test-report.md) |
| Postman Collection | [`docs/partners/arkhe.postman_collection.json`](./docs/partners/arkhe.postman_collection.json) |
| Contribuição | [`CONTRIBUTING.md`](./CONTRIBUTING.md) |

---

## Deploy

### Docker (Recomendado)

```bash
# Produção
docker compose -f docker-compose.yml up -d postgres redis
./setup.sh --prod

# Staging (com Caddy + auto-TLS)
docker compose -f docker-compose.staging.yml up -d
```

### CI/CD

O pipeline de CI (`main` branch) executa:
1. Lint + Type Check
2. Validação de dados de demonstração
3. Testes com PostgreSQL
4. Build Docker
5. Deploy para staging (com smoke tests)

Ver [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) e
[`.github/workflows/staging-deploy.yml`](./.github/workflows/staging-deploy.yml).

---

## Scripts Úteis

| Script | Descrição |
|--------|-----------|
| `./setup.sh` | Setup completo do ambiente |
| `./scripts/deploy-vps.sh` | Deploy para VPS |
| `./scripts/load-test.sh` | Testes de carga com autocannon |
| `./scripts/smoke-test.sh` | Smoke tests pós-deploy |
| `./scripts/run-migrations.sh` | Aplicar migrações Prisma |
| `./scripts/backup-db.sh` | Backup da base de dados |
| `./scripts/restore-db.sh` | Restauro da base de dados |
| `./scripts/onboard-pilot-partner.sh` | Onboarding de parceiro piloto |
| `./scripts/verify-webhook-signature.sh` | Validação de assinatura HMAC |
| `./scripts/validate-demo-data.js` | Validação de dados demo |
| `./scripts/serve-playground.mjs` | Servidor de playground |

---

## Fluxo de Escrow

```
PENDING_DEPOSIT
      │
      ▼ (depósito confirmado via webhook do PSP)
FUNDS_SECURED
      │
      ▼ (opcional: o parceiro marca expedição)
DISPATCHED
      │
      ▼ (opcional: o parceiro marca entrega)
DELIVERED
      │
      ▼ (solicitação de libertação)
RELEASE_PENDING
      │
      ▼ (confirmação do PSP via webhook)
COMPLETED
```

Estados de exceção: `DISPUTE`, `REFUND_PENDING`, `REFUNDED`, `RELEASE_FAILED`,
`DEPOSIT_FAILED`, `DEPOSIT_EXPIRED`, `CANCELLED`, `MANUAL_REVIEW`.

---

## Licença

UNLICENSED — Uso interno. Projeto privado.

---

## Contactos

| Canal | Endereço |
|-------|----------|
| Email | arkhelabs.comercial@gmail.com |
| Suporte Piloto | [`docs/partners/pilot-support.md`](./docs/partners/pilot-support.md) |
