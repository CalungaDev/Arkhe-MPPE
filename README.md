# Arkhe Core

Arkhe Core is a non-custodial escrow orchestration engine for platforms, marketplaces, banks, fintechs and licensed PSPs. Arkhe does not receive, hold or move funds. It orchestrates escrow state, rules, PaymentInstructions, audit trails, idempotency, reconciliation and technical ledger entries while an authorized financial executor performs the money movement.

## What Arkhe Core is

Arkhe Core is the operational backend for conditional transactions where the product needs:

- escrow lifecycle orchestration through a deterministic state machine;
- technical instructions for an external financial executor;
- immutable technical ledger records for audit and reconciliation;
- inbox/outbox workers for reliable event handling;
- admin operations for disputes, reconciliation and audit integrity;
- partner isolation in a multi-tenant environment.

## What Arkhe Core is not

- It is not a PSP.
- It is not a wallet.
- It is not custodial.
- It does not receive, store or move third-party funds directly.
- It does not replace the licensed institution that executes money movement.

## Product boundaries

| Layer | Role |
| --- | --- |
| Arkhe Core | Non-custodial escrow engine that decides rules, states, technical instructions, audit and reconciliation. |
| Arkhe Link | Separate P2P and social-commerce experience that can consume the core through API or SDK. |
| Arkhe Business API | B2B gateway for partner platforms that should remain separable from the core domain. |
| Executor financeiro autorizado | PSP, bank, licensed wallet or equivalent regulated infrastructure that receives, holds and moves funds when applicable. |

## Arkhe vs Executor Financeiro

| Responsibility | Arkhe Core | PSP/Banco/Instituicao autorizada |
| --- | --- | --- |
| Receive funds | No | Yes |
| Hold funds | No | Yes, when applicable |
| Move funds | No | Yes |
| Confirm funding | Records confirmation | Executes/confirms |
| Emit technical instruction | Yes | Receives/processes |
| Execute payout | No | Yes |
| Execute refund | No | Yes |
| Control states | Yes | Not necessarily |
| Escrow rules | Yes | Optional |
| Technical ledger | Yes | Optional |
| Audit | Yes | Yes |
| Reconciliation | Yes | Yes |

## Who uses Arkhe Core

- Licensed PSPs.
- Banks.
- Marketplaces.
- Fintechs.
- B2B platforms.
- Licensed wallets.
- Institutions with regulated financial infrastructure.

## Who is the end user

Buyers, sellers, merchants, service providers and final customers usually do not integrate Arkhe Core directly. They experience the protected flow through a marketplace, a PSP app, a bank app, a co-branded checkout, a protected payment link or a PWA owned by a partner.

## Why the product exists

Arkhe Core is meant to be the system of record for escrow orchestration, not a custodial wallet or a thin API in front of a PSP. The product separates business state from financial execution so that the core can remain consistent even when the executor changes.

## Key principles

- Multi-tenancy by partner using `x-partner-id` and `x-api-key`.
- Scope-based authorization per API key.
- Idempotent escrow creation and payment instruction creation.
- Outbox-driven dispatch for provider calls outside DB transactions.
- Inbox idempotency for provider webhooks.
- Reconciliation and audit as first-class product capabilities.
- Monetary values stored as `BigInt` minor units.

## Public product message

Arkhe Core is a non-custodial escrow engine for platforms, marketplaces, banks, fintechs and PSPs. The engine orchestrates the lifecycle of the transaction, controls release and refund rules, emits technical instructions, stores audit evidence and keeps a technical ledger. The financial movement is always executed by an authorized institution such as a PSP, bank, licensed wallet or equivalent regulated infrastructure.

## Main docs

- [Product boundaries](docs/architecture/product-boundaries.md)
- [Partner guide](docs/partner-guide.md)
- [Domain glossary](docs/domain/glossary.md)
- [Domain status model](docs/domain/status-model.md)
- [Future domain refactors](docs/domain/future-domain-refactors.md)
- [Playground flow map](docs/playground-flow-map.md)
- [Protected Pay Demo](docs/pwa-demo.md)
- [Go-live checklist](docs/go-live-readiness-checklist.md)
- [Production hardening](docs/security/production-hardening.md)

## Local setup

```bash
cp .env.example .env
docker compose up -d
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run start:dev
```

When the API is up:

- Arkhe Escrow Validation Console: [playground/index.html](playground/index.html) or `http://localhost:3000/playground/`
- Arkhe Protected Pay Demo: [pwa/index.html](pwa/index.html) or `http://localhost:3000/pwa/`
- Swagger: `http://localhost:3000/api/v1/docs`
- Scalar: `http://localhost:3000/api/v1/reference`

## Validation Console and Protected Pay Demo

The Arkhe Escrow Validation Console is a guided demo surface, not a payment UI. Its labels are intentionally explicit so the browser experience makes it clear when Arkhe emits instructions and when the authorized financial executor confirms funding, payout or refund.

It supports:

- Guided Mode for PSP, bank, marketplace and B2B validation reviews
- Advanced/API Mode for raw payloads, responses, idempotency keys and provider event IDs
- Protected payment with release
- Refund
- Dispute with release or refund resolution
- Event timeline, ledger trail and final receipt

The Arkhe Protected Pay Demo is the simpler co-branded end-user journey. It uses the same escrow model, but trims the technical detail so a PSP can show a buyer-facing flow without exposing console-level diagnostics.

Use the Validation Console when you need technical validation, state inspection, ledgers or API-level execution.
Use the Protected Pay Demo when you want a guided, mobile-first flow that feels closer to a checkout or partner WebView.

See [docs/playground-flow-map.md](docs/playground-flow-map.md) for the console action map, [docs/pwa-demo.md](docs/pwa-demo.md) for the PWA guide, and [docs/partner-guide.md](docs/partner-guide.md) for the partner-facing narrative.

## Core folders

```text
src/
  app.module.ts
  main.ts
  common/
  modules/
prisma/
docs/
playground/
pwa/
sdk/
```
