# Domain Glossary

This archived document may contain older terminology. The current product positioning is PSP-first, non-custodial escrow orchestration.

## Arkhe Core

The non-custodial escrow engine that orchestrates states, technical instructions, audit, reconciliation and partner isolation.

- Controlled by: Arkhe Core.
- Does not mean: Arkhe receives, stores or moves money.

## Escrow

The transaction container that tracks the commercial agreement and the escrow lifecycle.

- Controlled by: Arkhe Core.
- Does not mean: money has already moved.

## Escrow Status

The lifecycle state of the escrow transaction.

- Controlled by: Arkhe Core.
- Does not mean: fulfillment is complete or that the financial executor has settled anything unless the status explicitly reflects that confirmation.

## Fulfillment Status

The state of the commercial, logistics or service condition that needs to happen for the escrow to be eligible for release or refund.

- Controlled by: partner, marketplace, merchant or operational workflow.
- Does not mean: funds were moved.

## PaymentInstruction

A technical instruction emitted by Arkhe to an authorized financial executor.

- Controlled by: Arkhe Core.
- Does not mean: the instruction has moved money by itself.

## Financial Executor

The authorized institution that receives, holds or moves funds when applicable.

- Controlled by: PSP, bank, regulated wallet provider or equivalent regulated infrastructure.
- Does not mean: it owns the escrow logic.

## PSP

A payment service provider that can execute funding, payout or refund operations.

- Controlled by: the PSP.
- Does not mean: Arkhe becomes a PSP.

## Bank

A regulated financial institution that can execute money movement and act as financial executor in the Arkhe model.

- Controlled by: the bank.
- Does not mean: Arkhe keeps custody.

## Marketplace

The platform that originates the commercial transaction and presents the user-facing experience.

- Controlled by: the marketplace.
- Does not mean: it must build an escrow engine from scratch.

## Partner

The direct Arkhe customer integrated through API, SDK or internal platform integration.

- Controlled by: the partner.
- Does not mean: the end user integrates Arkhe directly.

## Buyer

The party who pays or receives protected goods/services in the user-facing journey.

- Controlled by: the partner experience.
- Does not mean: direct Arkhe integration is required.

## Seller / Merchant

The party who provides the good or service and receives the final release when the executor confirms it.

- Controlled by: the partner experience.
- Does not mean: Arkhe moves or releases funds on its own.

## Funding

The external confirmation that funds were received or secured by the financial executor.

- Controlled by: the executor.
- Does not mean: Arkhe has custody.

## Release

The action that allows the seller or merchant to receive funds once the conditions are satisfied.

- Controlled by: Arkhe emits the instruction; the executor confirms execution.
- Does not mean: Arkhe moved money.

## Refund

The action that returns funds to the buyer when the workflow requires it.

- Controlled by: Arkhe emits the instruction; the executor confirms execution.
- Does not mean: Arkhe moved money.

## Payout

The financial executor execution that delivers funds to the beneficiary.

- Controlled by: the executor.
- Does not mean: an Arkhe-only action.

## Dispute

A state where the transaction is paused or routed for manual resolution due to disagreement, evidence or exception handling.

- Controlled by: Arkhe policy and administrative workflow.
- Does not mean: a financial completion happened.

## Evidence

Supporting documents, URLs or metadata used to justify a dispute or operational decision.

- Controlled by: the partner or admin workflow.
- Does not mean: the system can infer completion automatically.

## LedgerEntry

An internal technical accounting line used for traceability and reconciliation.

- Controlled by: Arkhe Core.
- Does not mean: a bank statement or funds account.

## AuditLog

An immutable record of state changes, actions and contextual metadata.

- Controlled by: Arkhe Core.
- Does not mean: a payment execution receipt.

## InboxEvent

An inbound provider event that Arkhe deduplicates and processes exactly once.

- Controlled by: Arkhe Core.
- Does not mean: the provider event is trusted before validation.

## OutboxEvent

An internal event used by Arkhe to dispatch work safely outside the transaction boundary.

- Controlled by: Arkhe Core.
- Does not mean: external delivery already happened.

## ReconciliationRun

A reconciliation execution that compares Arkhe data with executor/provider data.

- Controlled by: Arkhe Core.
- Does not mean: a state transition by itself.

## ReconciliationItem

A mismatch or review item produced by reconciliation.

- Controlled by: Arkhe Core.
- Does not mean: the mismatch is automatically resolved.

## Webhook

An HTTP event sent from the executor or partner to Arkhe, or from Arkhe to a partner.

- Controlled by: the sender.
- Does not mean: the data is accepted without signature or idempotency checks.

## Idempotency Key

A request key used to avoid duplicate side effects on retries.

- Controlled by: the caller.
- Does not mean: the request itself is valid.
