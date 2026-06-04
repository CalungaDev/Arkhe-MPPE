# Arkhe Core Partner Guide

Arkhe Core is a non-custodial escrow orchestration API for PSPs, banks, marketplaces, fintechs and B2B platforms.

Arkhe does not receive, custody or move funds. It orchestrates state, rules, technical instructions, audit, ledger and reconciliation while an authorized financial executor performs funding, payout and refund.

## Table of Contents

1. Introduction
2. Non-custodial model
3. Core concepts
4. Quickstart in 5 minutes
5. Main flows
6. States
7. Financial executor integration
8. Webhooks
9. Ledger and audit
10. Authentication and security
11. API reference
12. Sandbox and Validation Console
13. Protected Pay Demo
14. Go-live checklist

## Introduction

### What Arkhe Core is

Arkhe Core is the orchestration layer for conditional commerce. It coordinates the escrow lifecycle, emits `PaymentInstruction` records, records events, keeps a technical ledger and supports reconciliation.

### What Arkhe Core does not do

- Arkhe does not receive funds.
- Arkhe does not custody funds.
- Arkhe does not move funds.
- Arkhe does not become a PSP.
- Arkhe does not replace the regulated institution that executes the money movement.

### Who it is for

- PSPs
- Banks
- Marketplaces
- Fintechs
- B2B platforms
- Licensed wallets
- Regulated financial infrastructure providers

### Use cases

- Protected marketplace payments
- Release on delivery or service completion
- Refund on dispute or policy decision
- Escrow-backed B2B milestone payments
- PSP validation with a non-custodial orchestration layer

## Non-custodial model

### Arkhe vs financial executor

| Responsibility | Arkhe Core | Authorized financial executor |
| --- | --- | --- |
| Receive funds | No | Yes |
| Custody funds | No | Yes, when applicable |
| Move funds | No | Yes |
| Confirm funding | Records confirmation | Executes / confirms |
| Control escrow state | Yes | Not necessarily |
| Evaluate release/refund rules | Yes | Optional |
| Emit PaymentInstruction | Yes | Receives / processes |
| Execute payout | No | Yes |
| Execute refund | No | Yes |
| Maintain technical ledger | Yes | Optional |
| Send / receive webhooks | Yes | Yes |
| Reconcile events | Yes | Yes |
| Operational audit | Yes | Yes |

Arkhe Core does not move funds. A completed release or refund is only recorded after confirmation from the authorized financial executor.

### Flow of money vs flow of state

- Money flow happens in the executor.
- State flow happens in Arkhe.
- The marketplace or platform starts the commercial journey.
- The buyer and seller experience the protected flow through their own interface.

### Risks Arkhe reduces

- Duplicate actions through idempotency
- Lost callbacks through inbox/outbox
- Late or ambiguous financial updates through reconciliation
- Manual operational drift through a technical audit trail

## Core concepts

### Escrow

The transaction container that tracks the commercial agreement and the escrow lifecycle.

### Partner

The direct customer integrated to Arkhe by API, SDK or internal platform integration.

### Buyer and seller

The user-facing parties of the protected flow. They usually do not integrate Arkhe directly.

### Financial executor

The licensed PSP, bank, wallet or regulated infrastructure that performs funding, payout or refund.

### PaymentInstruction

An auditable technical instruction emitted by Arkhe and executed by the authorized financial executor.

### LedgerEntry

An internal technical accounting record used for traceability and reconciliation.

### AuditLog

An immutable record of state changes and actor context.

### Webhook

An inbound or outbound HTTP event used to notify Arkhe or its partners.

### Reconciliation

The comparison between Arkhe records and executor/provider records to detect mismatches or delayed confirmations.

### Idempotency

The mechanism that prevents duplicate side effects when a caller retries a request.

## Quickstart in 5 minutes

### Step 1 - Create a demo partner

Actor: Admin

Arkhe action: creates a partner and API key.

Financial executor action: none.

Initial status: none.

New status: partner ready.

### Step 2 - Create an escrow

Actor: Partner / marketplace.

Arkhe action: creates escrow state and a deposit instruction.

Financial executor action: none.

Initial status: none.

New status: `PENDING_DEPOSIT`.

### Step 3 - Confirm funding in the executor sandbox

Actor: Financial executor sandbox operator.

Arkhe action: records the inbound confirmation.

Financial executor action: confirms funding.

Initial status: `PENDING_DEPOSIT`.

New status: `FUNDS_SECURED`.

### Step 4 - Inspect the escrow

Actor: Partner.

Arkhe action: returns escrow, instruction and ledger data.

Financial executor action: none.

Initial status: `FUNDS_SECURED`.

New status: unchanged.

### Step 5 - Emit a release instruction

Actor: Partner or automation rule.

Arkhe action: emits a release `PaymentInstruction`.

Financial executor action: none yet.

Initial status: `DELIVERED`.

New status: `RELEASE_PENDING`.

### Step 6 - Confirm payout in the executor sandbox

Actor: Financial executor sandbox operator.

Arkhe action: records the final confirmation.

Financial executor action: confirms payout.

Initial status: `RELEASE_PENDING`.

New status: `COMPLETED`.

### Step 7 - Inspect ledger and events

Actor: Partner or ops user.

Arkhe action: exposes ledger, audit and reconciliation data.

Financial executor action: none.

Initial status: `COMPLETED`.

New status: unchanged.

## Main flows

### Protected payment

1. Partner creates escrow.
2. Financial executor confirms funding.
3. Arkhe marks funds as secured.
4. Buyer and seller continue the fulfillment journey.

### Release

1. Fulfillment condition is met.
2. Arkhe emits a release `PaymentInstruction`.
3. Executor processes payout.
4. Executor confirms the result.
5. Arkhe marks the escrow as `COMPLETED`.

### Refund

1. Refund is requested or decided.
2. Arkhe emits a refund `PaymentInstruction`.
3. Executor processes refund.
4. Executor confirms the result.
5. Arkhe marks the escrow as `REFUNDED`.

### Dispute

1. Dispute is opened.
2. Release or refund eligibility is suspended or reviewed.
3. Evidence may be attached.
4. An admin or resolver decides the outcome.
5. Arkhe emits the resulting release or refund instruction.
6. The executor confirms execution.

### Failure and reconciliation

1. The executor response fails or times out.
2. Instruction status becomes `UNKNOWN` or `FAILED`.
3. Arkhe retries, queries the provider or reconciles later.
4. The final escrow state changes only after trustworthy confirmation.

### Cancellation before funding

1. The escrow is cancelled before funding confirmation or by a safe rule.
2. No payout is implied.
3. The transaction closes safely.

## States

### Escrow Status

- `PENDING_DEPOSIT`: waiting for external funding confirmation.
- `FUNDS_SECURED`: funding confirmed by the executor.
- `RELEASE_PENDING`: release instruction emitted, execution not yet confirmed.
- `REFUND_PENDING`: refund instruction emitted, execution not yet confirmed.
- `DISPUTED`: dispute opened.
- `MANUAL_REVIEW`: operational exception.
- `COMPLETED`: release or payout confirmed by the executor.
- `REFUNDED`: refund confirmed by the executor.
- `CANCELLED`: closed without funding or by safe cancellation rule.
- `DISPATCHED` and `DELIVERED`: fulfillment states, not financial settlement.

### Fulfillment Status

Fulfillment describes the commercial or logistical condition. It does not move money.

### PaymentInstruction Status

`PENDING`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `UNKNOWN`

- `UNKNOWN` means Arkhe does not know the final result yet and must retry, query or reconcile.
- Future recommended statuses:
  - `CREATED`
  - `SENT`
  - `ACKNOWLEDGED`
  - `CANCELLED`
  - `EXPIRED`

## Financial executor integration

### PSP / Bank / Wallet

Arkhe keeps provider-specific logic behind adapters so the core does not depend on a single provider contract.

### Funding confirmation

Arkhe receives a provider webhook or reconciliation result and advances the escrow state.

### Payout confirmation

Arkhe waits for the external confirmation before marking a release as final.

### Refund confirmation

Arkhe waits for the external confirmation before marking a refund as final.

### Status UNKNOWN

Use `UNKNOWN` when the provider response is ambiguous or incomplete.

### Retry

Retries should be idempotent and safe.

### Reconciliation

Use reconciliation when webhooks are delayed, missing or ambiguous.

## Webhooks

### Inbound webhooks

Inbound webhooks come from the executor or provider into Arkhe.

### Outbound webhooks

Outbound webhooks are sent from Arkhe to partners.

### HMAC

Signatures are used to authenticate the payload and protect raw-body integrity.

### Idempotency

Duplicate webhook delivery must not produce duplicate state changes.

### Duplicate events

Arkhe deduplicates provider events by provider and provider event ID.

### Retries

Retries are expected and should be safe.

### Security

- Validate timestamp tolerance.
- Validate signature over the raw payload.
- Store or log invalid attempts separately when needed.

## Ledger and audit

### Technical ledger

Arkhe writes technical ledger entries to preserve a trace of the financial lifecycle.

### Audit trail

State changes, actor context and decision metadata are recorded for operational proof.

### Hash chain

Where applicable, audit exports can be hash-chained.

### Export

Audit data can be exported for compliance and review.

### Historical lookup

Use the escrow, instruction, ledger and audit endpoints to reconstruct what happened.

### ReconciliationRun / ReconciliationItem

Reconciliation is modeled as runs and items so operational teams can review mismatches safely.

## Authentication and security

### API keys

Partners use an API key and partner ID.

### Partner ID

The partner ID scopes access and multi-tenancy.

### Admin auth

Admin routes use bearer session tokens.

### Scopes

Scopes limit what a partner can do.

### Headers

Common headers include `x-partner-id`, `x-api-key`, `Idempotency-Key` and signature-related headers when enabled.

### HMAC

HMAC can be required per partner API key for request signing.

### Nonce

Nonce headers protect against replay when request signing is enabled.

### Environments

Use sandbox or development flows for testing. Production must remain controlled.

### Sensitive data

Do not treat the sandbox or demo data as real funds.

## API reference

The API reference stays available in Scalar and Swagger.

### Groups

- Getting Started
- Partners
- Escrows
- Payment Instructions
- Financial Executor Sandbox
- Webhooks
- Ledger
- Reconciliation
- Operations
- Observability
- Admin

### Important endpoints

- `POST /api/v1/admin/auth/bootstrap-demo`
- `POST /api/v1/admin/partners`
- `POST /api/v1/escrows`
- `GET /api/v1/escrows/:id`
- `GET /api/v1/escrows/:id/payment-instructions`
- `GET /api/v1/escrows/:id/ledger`
- `POST /api/v1/escrows/:id/request-release`
- `POST /api/v1/escrows/:id/request-refund`
- `POST /api/v1/escrows/:id/open-dispute`
- `POST /api/v1/webhooks/providers/:provider`
- `POST /api/v1/admin/sandbox/psp/instructions/:paymentInstructionId/succeed`
- `GET /api/v1/admin/reconciliation/runs`
- `GET /api/v1/admin/reconciliation/items`
- `GET /api/v1/admin/ops/dashboard`
- `GET /api/v1/ops/health/ready`

## Sandbox and Validation Console

### What sandbox is

Sandbox is a simulation of the financial executor.

### What is simulated

- funding confirmation
- payout confirmation
- refund confirmation
- failed instructions
- unknown outcomes
- duplicate webhooks
- reconciliation scenarios

### What is not real money

The sandbox does not move real money.

### Full journey

Use the playground to create a partner, create an escrow, confirm funding, emit release, confirm payout and inspect ledger and events.

### Validation Console

The playground has been upgraded into the Arkhe Escrow Validation Console.

It is a guided demo surface for:

- Protected payment with release
- Refund
- Dispute with release or refund resolution

The console shows:

- guided steps for product, operations and business reviews;
- an advanced/API view with raw payloads and responses;
- distinct partner, buyer/seller, financial executor and Arkhe views;
- escrow lifecycle, fulfillment and PaymentInstruction states;
- event timeline, ledger trail and final receipt.

Use it to explain:

- Arkhe orchestrates state and emits PaymentInstructions.
- The authorized financial executor confirms funding, payout and refund.
- Fulfillment events do not settle funds automatically.
- The sandbox does not move real money.

### Protected Pay Demo

The Arkhe Protected Pay Demo is the lighter end-user surface for co-branded checkout-style journeys.

It is designed to show:

- a simple mobile-first escrow flow;
- a buyer, merchant and financial executor journey without technical clutter;
- the same non-custodial model, with Arkhe orchestrating state and instructions behind the scenes;
- a clear distinction between the public demo and the Validation Console.

Use the Protected Pay Demo when a PSP wants to show what the experience feels like for a buyer or merchant.

Use the Validation Console when the audience needs technical details such as payloads, ledger entries, state inspection or operational diagnostics.

Validation Console = operational and technical validation.
Protected Pay Demo = simple end-user and co-branded flow experience.

## Go-live checklist

### Minimum requirements

- API docs enabled in the right environment.
- Sandbox understood and isolated from production money flows.
- Partner credentials and scopes configured.
- Webhook signing and idempotency configured.
- Reconciliation available for delayed or unknown responses.

### Technical checklist

- Build passes.
- Tests pass.
- Swagger and Scalar load.
- Ledger and audit endpoints are available.

### Operational checklist

- Partner onboarding is documented.
- Operational owners are defined.
- Reconciliation and alerting are enabled.

### Security checklist

- API keys are scoped.
- HMAC is enabled where required.
- Nonce and timestamp checks are understood.

### Reconciliation checklist

- Provider references are captured.
- Unknown outcomes are recoverable.
- Mismatches are reviewable.
