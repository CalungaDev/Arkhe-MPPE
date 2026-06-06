# Arkhe Core

Arkhe Core is a PSP-first, non-custodial escrow orchestration engine for PSPs, banks, gateways and digital platforms that want to launch protected payment experiences without building escrow lifecycle infrastructure from scratch.

Arkhe does not act as a PSP, wallet, bank, custodian or payment processor. Financial execution, licensing, KYC/KYB, wallet/account management, financial authentication and settlement remain under the responsibility of the PSP or regulated payment partner.

Arkhe provides the technical engine for protected payment flows: escrow state, payment instructions, lifecycle rules, release, refund, dispute, events, webhooks, logical ledger, audit trail and reconciliation.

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
- It does not replace the authorized institution that executes money movement.

## Product boundaries

| Layer | Role |
| --- | --- |
| Arkhe Core | Non-custodial escrow orchestration engine for protected payment workflows that decides rules, states, technical instructions, audit and reconciliation. |
| Arkhe Link | Product-bounding label for a future buyer/seller experience that could consume the core through API or SDK. Not implemented as a separate module in this repository. |
| Arkhe Business API | Product-bounding label for a future partner-facing gateway layer. Not implemented as a separate module in this repository. |
| Executor financeiro autorizado | PSP, bank, regulated payment institution or equivalent regulated infrastructure that receives, holds and moves funds when applicable. |

## Essential UX surfaces

The product strategy is limited to three official experiences:

- PSP Native Experience
- Hosted WebView Experience
- Protected Payment Link / QR

SDK nativo, embedded components, checkout co-branded avançado e white-label sofisticado ficam para fases posteriores.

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
- Regulated wallet providers.
- Institutions with regulated financial infrastructure.

## Who is the end user

Buyers, sellers, merchants, service providers and final customers usually do not integrate Arkhe Core directly. They experience the protected flow through a marketplace, a PSP app, a bank app, a partner-hosted WebView, a protected payment link or a reference surface owned by a partner.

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

Arkhe Core is a non-custodial escrow orchestration engine for protected payment workflows. It orchestrates the lifecycle of the transaction, controls release and refund rules, emits technical instructions, stores audit evidence and keeps a technical ledger. The financial movement is always executed by an authorized institution such as a PSP, bank, regulated payment institution or equivalent regulated infrastructure.

## Main docs

- [PSP vs Arkhe responsibilities](docs/product/psp-vs-arkhe-responsibilities.md)
- [Glossary](docs/product/glossary.md)
- [UX language](docs/product/ux-language.md)
- [Essential experiences](docs/product/essential-experiences.md)
- [Public status map](docs/product/public-status-map.md)
- [Scope decisions](docs/product/scope-decisions.md)
- [Docs portal](docs/index.html)
- [Integration overview](docs/integration/overview.html)
- [Webhooks](docs/integration/webhooks.html)
- [Reconciliation](docs/integration/reconciliation.html)
- [Operational readiness](docs/operations/readiness.html)
- [Production hardening](docs/security/production-hardening.md)

## Archived references

- [Product boundaries](docs/archive/product-boundaries.md)
- [Domain glossary](docs/archive/domain-glossary.md)
- [Domain status model](docs/archive/domain-status-model.md)
- [Partner guide](docs/archive/partner-guide.md)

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

- Arkhe Docs Portal: [docs/index.html](docs/index.html) or `http://localhost:3000/docs/`
- Reference Demo: [pwa/index.html](pwa/index.html) or `http://localhost:3000/pwa/`
- API reference (Scalar): `http://localhost:3000/api/v1/reference`
- Swagger fallback: `http://localhost:3000/api/v1/docs`

If the backend is not running, open the HTML files directly from the workspace. The docs portal and Reference Demo are static browser experiences. The API server is only required for live backend-backed actions and for the live API reference routes.

## Product Surfaces

The Arkhe Docs Portal is the main front door. It explains the product first, then routes the reader to the right surface: reference surface or API reference.

It supports:

- PSP-first positioning and non-custodial model
- Protected payment lifecycle and responsibilities
- PSP Native, Hosted WebView and Protected Payment Link/QR as official surfaces, with WebView and Link/QR still at specification stage
- Release, refund and dispute
- Event timeline, ledger trail and final receipt

The Reference Surface is a reference surface for validating protected payment flows. It uses the same escrow model, but trims the technical detail so a PSP can review a buyer-facing flow without exposing console-level diagnostics.

Use the Reference Surface when you want a guided, mobile-first flow that feels closer to a partner-hosted WebView.
Use the API reference (Scalar) when the integration team wants endpoint-level detail.

See [docs/index.html](docs/index.html) for the main portal, [docs/integration/webhooks.html](docs/integration/webhooks.html) for the event model, [docs/integration/reconciliation.html](docs/integration/reconciliation.html) for provider alignment, and [docs/operations/readiness.html](docs/operations/readiness.html) for operational readiness.

## Core folders

```text
src/
  app.module.ts
  main.ts
  common/
  modules/
prisma/
docs/
pwa/
sdk/
```
