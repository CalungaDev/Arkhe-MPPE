# Arkhe Core

Arkhe Core is a non-custodial escrow orchestration engine for PSPs, banks, gateways, regulated payment partners and digital platforms that want to launch protected payment experiences without building escrow lifecycle infrastructure from scratch.

Arkhe does not act as a PSP, wallet, bank, custodian or payment processor. Financial execution, licensing, KYC/KYB, wallet/account management, financial authentication and settlement remain under the responsibility of the PSP, bank or regulated payment partner.

Arkhe provides the technical engine for protected payment flows: escrow state, payment instructions, lifecycle rules, release, refund, dispute, events, webhooks, logical ledger, audit trail and reconciliation.

## One engine, multiple implementation models

Arkhe Core is the engine. The partner decides how the protected payment experience appears in its own ecosystem.

The same escrow engine can support:

| Implementation model   | Description                                                                                                                                                         | Best fit                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| PSP Native App         | The PSP embeds protected payments inside its existing app, wallet, portal, checkout or backoffice. Arkhe runs behind the scenes through API and webhooks.           | PSPs, banks, wallets and gateways that want full control of the customer experience.              |
| Co-branded Experience  | The partner launches a dedicated protected payment flow with configurable branding. Arkhe powers the escrow lifecycle while the PSP remains the financial executor. | Partners that want faster market validation without rebuilding the entire UX inside the main app. |
| Protected Payment Link | A seller, merchant, agent or platform generates a protected payment link. The buyer opens the link, pays through the PSP, and Arkhe controls the escrow lifecycle.  | Marketplaces, social commerce, invoices, assisted sales and partner-led payment flows.            |

These are implementation models, not separate engines. The lifecycle, state machine, payment instructions, ledger, webhooks, audit trail and reconciliation remain the same.

## What Arkhe Core is

Arkhe Core is the operational backend for conditional transactions where the product needs:

* escrow lifecycle orchestration through a deterministic state machine;
* technical instructions for an external financial executor;
* reliable provider and partner event handling;
* release, refund, dispute and cancellation logic;
* immutable technical ledger records for audit and reconciliation;
* inbox/outbox workers for reliable event delivery;
* admin operations for disputes, reconciliation and audit integrity;
* partner isolation in a multi-tenant environment.

## What Arkhe Core is not

* It is not a PSP.
* It is not a wallet.
* It is not custodial.
* It does not receive, store or move third-party funds directly.
* It does not replace the authorized institution that executes money movement.
* It does not require the partner to use a specific user interface.

## Product boundaries

| Layer                         | Role                                                                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arkhe Core                    | Non-custodial escrow orchestration engine that controls states, rules, technical instructions, webhooks, audit and reconciliation.                   |
| PSP Native Integration        | Implementation model where the PSP embeds protected payments directly into its own app, wallet, portal, checkout or internal systems.                |
| Co-branded Experience         | Implementation model where the partner launches a dedicated protected payment journey with configurable branding and PSP-backed financial execution. |
| Protected Payment Link        | Implementation model where a protected payment can be started from a link shared by a seller, merchant, agent, marketplace or platform.              |
| Authorized financial executor | PSP, bank, regulated payment institution or equivalent regulated infrastructure that receives, holds and moves funds when applicable.                |

## Arkhe vs financial executor

| Responsibility                     | Arkhe Core                              | PSP/Bank/Authorized institution |
| ---------------------------------- | --------------------------------------- | ------------------------------- |
| Receive funds                      | No                                      | Yes                             |
| Hold funds                         | No                                      | Yes, when applicable            |
| Move funds                         | No                                      | Yes                             |
| Execute payment authentication     | No                                      | Yes                             |
| Perform KYC/KYB                    | No                                      | Yes                             |
| Maintain customer wallet/account   | No                                      | Yes                             |
| Confirm funding                    | Records confirmation                    | Executes/confirms               |
| Emit technical payment instruction | Yes                                     | Receives/processes              |
| Execute payout/release             | No                                      | Yes                             |
| Execute refund                     | No                                      | Yes                             |
| Control escrow states              | Yes                                     | May consume state               |
| Define lifecycle rules             | Yes, according to partner configuration | May provide policy input        |
| Maintain technical ledger          | Yes                                     | Optional/internal               |
| Maintain audit trail               | Yes                                     | Yes                             |
| Run reconciliation                 | Yes                                     | Yes, with provider data         |

## Who can use Arkhe Core

Arkhe can be used by:

* licensed PSPs;
* banks;
* payment gateways;
* regulated wallet providers;
* marketplaces;
* e-commerce platforms;
* B2B platforms;
* fintechs;
* logistics and delivery platforms;
* digital platforms working with a PSP or regulated payment partner.

A company does not need to be a PSP to use Arkhe as software. However, if the company is not licensed to provide payment services, the financial movement must be executed by a PSP, bank or authorized payment partner.

## Who is the end user

Buyers, sellers, merchants, service providers and final customers usually do not integrate Arkhe Core directly. They experience the protected payment flow through:

* a PSP app;
* a bank or wallet app;
* a marketplace checkout;
* a partner portal;
* a co-branded journey;
* a protected payment link;
* a partner-owned customer experience.

Arkhe remains the orchestration layer behind the transaction.

## How Arkhe fits into a PSP ecosystem

A typical PSP integration works as follows:

1. The buyer, seller, merchant or platform starts a protected payment flow.
2. The PSP app, partner platform or payment link calls Arkhe Core to create an escrow.
3. Arkhe creates the escrow record and returns the current state and required payment instruction.
4. The PSP executes the financial operation in its own regulated environment.
5. The PSP sends a funding confirmation or provider event to Arkhe.
6. Arkhe updates the escrow lifecycle and emits partner-facing webhooks.
7. Delivery, confirmation, dispute, release or refund events are processed according to the configured rules.
8. Arkhe emits the technical instruction for release or refund.
9. The PSP executes the financial movement.
10. Arkhe records ledger entries, audit evidence and reconciliation state.

## Why the product exists

Protected payment flows require more than a payment API. They require state control, event handling, release/refund rules, evidence, auditability and reconciliation.

Arkhe Core exists to provide that escrow orchestration layer without forcing the PSP or partner to rebuild it from scratch.

The product separates business state from financial execution so the escrow engine remains consistent while the PSP, bank or regulated payment partner continues to control money movement.

## Key principles

* Non-custodial by design.
* PSP-first and partner-ready.
* Multi-tenancy by partner using `x-partner-id` and `x-api-key`.
* Scope-based authorization per API key.
* Idempotent escrow creation and payment instruction creation.
* Outbox-driven dispatch for provider calls outside database transactions.
* Inbox idempotency for provider webhooks.
* Reconciliation and audit as first-class product capabilities.
* Monetary values stored as `BigInt` minor units.
* One escrow engine that can power native app, co-branded and link-based implementations.

## Public product message

Arkhe Core is a non-custodial escrow orchestration engine for protected payment workflows. It allows PSPs, banks, regulated payment partners and digital platforms to launch protected payment experiences through native app integration, co-branded flows or protected payment links.

Arkhe controls the transaction lifecycle, release and refund logic, technical instructions, audit evidence, ledger records and reconciliation. The financial movement is always executed by an authorized institution such as a PSP, bank, regulated payment institution or equivalent regulated infrastructure.

## Recommended validation path

For PSP or partner validation, the recommended starting point is an API-first sandbox pilot.

The pilot should demonstrate:

* escrow creation;
* payment instruction generation;
* funding confirmation by the PSP or sandbox provider;
* transition to funds secured;
* delivery confirmation;
* release or refund instruction;
* outbound partner webhooks;
* ledger and audit trail;
* reconciliation against provider events.

After the engine is validated, the partner can choose the preferred implementation model:

* native integration inside the PSP app or platform;
* co-branded protected payment journey;
* protected payment link.

## Main docs

* [PSP vs Arkhe responsibilities](docs/product/psp-vs-arkhe-responsibilities.md)
* [Essential experiences](docs/product/essential-experiences.md)
* [Glossary](docs/product/glossary.md)
* [UX language](docs/product/ux-language.md)
* [Public status map](docs/product/public-status-map.md)
* [Scope decisions](docs/product/scope-decisions.md)
* [Docs portal](docs/index.html)
* [Integration overview](docs/integration/overview.html)
* [Webhooks](docs/integration/webhooks.html)
* [Reconciliation](docs/integration/reconciliation.html)
* [Operational readiness](docs/operations/readiness.html)
* [Production hardening](docs/security/production-hardening.md)

## Partner validation docs

The following documents define how Arkhe should be presented to PSPs, banks and partner platforms during validation:

* `docs/partners/integration-models.md`
* `docs/partners/psp-ecosystem-fit.md`
* `docs/partners/psp-integration-pack.md`
* `docs/partners/validation-to-contract-plan.md`

If these files are not present in the local workspace yet, they should be added as part of the PSP validation sprint.

## Archived references

* [Product boundaries](docs/archive/product-boundaries.md)
* [Domain glossary](docs/archive/domain-glossary.md)
* [Domain status model](docs/archive/domain-status-model.md)
* [Partner guide](docs/archive/partner-guide.md)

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

* Arkhe Docs Portal: [docs/index.html](docs/index.html) or `http://localhost:3000/docs/`
* API reference (Scalar): `http://localhost:3000/api/v1/reference`
* Swagger fallback: `http://localhost:3000/api/v1/docs`
* Reference Demo: [pwa/index.html](pwa/index.html) or `http://localhost:3000/pwa/`

If the backend is not running, open the HTML files directly from the workspace. The docs portal and reference demo are static browser experiences. The API server is only required for live backend-backed actions and for the live API reference routes.

## Validation surfaces

The Arkhe Docs Portal is the main front door. It explains the product, the non-custodial model, the PSP responsibilities and the available implementation models.

The API reference is the main technical surface for integration teams. It provides endpoint-level detail for sandbox and partner validation.

The Reference Demo is a lightweight validation surface for showing how a protected payment flow could appear to buyers, sellers or partner teams. It is not the main product surface and should not be treated as the final UX for every partner.

Use:

* the Docs Portal to understand the product and operating model;
* the API reference to evaluate technical integration;
* the Reference Demo to discuss possible user journeys;
* the partner validation docs to move from technical review to pilot agreement.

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