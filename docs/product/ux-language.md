# UX and Public Language

This document defines how Arkhe should describe protected payment flows across user-facing screens, partner material and technical PSP discussions.

The main rule is simple:

Arkhe controls the protected payment lifecycle. The PSP, bank or authorized payment partner executes the financial movement.

## Audience levels

Arkhe language should change depending on the audience.

| Audience                  | Goal                                                    | Language style                             |
| ------------------------- | ------------------------------------------------------- | ------------------------------------------ |
| Buyer/seller/end user     | Understand status and next action                       | Simple, action-oriented and non-technical. |
| Merchant/platform/partner | Understand value, responsibilities and operating model  | Commercial but precise.                    |
| PSP/bank/integration team | Understand API, events, instructions and reconciliation | Technical, explicit and boundary-aware.    |

## Technical to public mapping

| Technical term       | End-user language                          | Partner/PSP language                           |
| -------------------- | ------------------------------------------ | ---------------------------------------------- |
| escrow               | protected payment / pagamento protegido    | escrow lifecycle / protected payment lifecycle |
| escrow orchestration | protected payment flow                     | escrow orchestration                           |
| payment instruction  | not shown directly                         | technical payment instruction                  |
| release              | release payment / liberar pagamento        | release instruction / release execution        |
| refund               | request refund / solicitar reembolso       | refund instruction / refund execution          |
| dispute              | open dispute / abrir disputa               | dispute lifecycle                              |
| reconciliation       | not shown directly                         | operational reconciliation                     |
| logical ledger       | transaction history / histórico do fluxo   | technical ledger                               |
| audit trail          | proof / flow record / comprovativo técnico | audit trail / evidence trail                   |
| PSP adapter          | not shown                                  | PSP adapter / provider integration             |
| webhook              | not shown                                  | webhook / event callback                       |
| provider event       | not shown                                  | provider event                                 |
| non-custodial        | not shown unless needed                    | non-custodial operating model                  |

## Public user-facing language

Use these phrases in buyer/seller screens:

* Protected payment
* Pagamento protegido
* Payment status
* Estado do pagamento
* Payment confirmed
* Pagamento confirmado
* Awaiting payment
* Aguardando pagamento
* Awaiting delivery
* Aguardando entrega
* Delivery confirmed
* Entrega confirmada
* Release payment
* Liberar pagamento
* Request refund
* Solicitar reembolso
* Refund requested
* Reembolso solicitado
* Open dispute
* Abrir disputa
* Dispute in review
* Disputa em análise
* Payment released
* Pagamento liberado
* Payment refunded
* Pagamento reembolsado
* Transaction proof
* Comprovativo da transação

## Partner-facing language

Use these phrases in partner, marketplace or merchant-facing material:

* Launch protected payments through your own customer experience.
* Add escrow logic without becoming the financial executor.
* Use Arkhe to control lifecycle, release, refund, dispute, events and audit.
* Keep payment execution with your PSP, bank or authorized payment partner.
* Choose the implementation model: native app, co-branded journey or protected payment link.
* Arkhe provides the orchestration layer; your financial partner executes the money movement.
* A non-licensed platform can use Arkhe through a PSP or authorized payment partner.

## PSP-facing language

Use these phrases with PSPs, banks and integration teams:

* Arkhe is a non-custodial escrow orchestration engine.
* Arkhe does not receive, hold or move funds.
* Arkhe emits technical payment instructions.
* The PSP executes funding, release, refund and settlement.
* Arkhe maintains escrow lifecycle state, audit trail, technical ledger and reconciliation state.
* Arkhe integrates through APIs, provider webhooks and partner webhooks.
* The same engine can power native app flows, co-branded flows and protected payment links.
* PSP integration can start in sandbox with a simulated PSP adapter or provider callback flow.

## Restricted terms in final end-user UX

Avoid showing these terms to buyers, sellers or final customers:

* escrow orchestration
* payment instruction
* technical ledger
* reconciliation
* adapter
* PSP route
* webhook
* provider event
* idempotency
* non-custodial
* outbox
* inbox
* settlement, unless required by the PSP
* regulated executor

These terms may be used in institutional, technical or integration documentation.

## Language to avoid everywhere

Avoid these statements:

* Arkhe holds your money.
* Arkhe keeps the funds safe.
* Arkhe moves the money.
* Arkhe pays the seller.
* Arkhe refunds the buyer.
* Arkhe is your wallet.
* Arkhe is the payment provider.
* Arkhe replaces the PSP.
* Anyone can operate escrow independently with Arkhe.
* Funds are stored in Arkhe.

Use instead:

* The payment is processed by the PSP or authorized payment partner.
* Arkhe controls the protected payment lifecycle.
* Arkhe records the status and evidence of the flow.
* Arkhe sends the technical instruction for release or refund.
* The PSP or authorized payment partner executes the financial movement.
* The funds are handled by the authorized financial executor.

## Preferred public phrasing

| Instead of           | Use                                         |
| -------------------- | ------------------------------------------- |
| Arkhe escrow         | protected payment powered by Arkhe          |
| escrow orchestration | protected payment flow                      |
| payment instruction  | next payment step, only if user-facing      |
| release              | release payment / liberar pagamento         |
| refund               | request refund / solicitar reembolso        |
| dispute              | open dispute / abrir disputa                |
| reconciliation       | operational confirmation, only for partners |
| logical ledger       | transaction history, only simplified        |
| audit trail          | transaction proof / technical proof         |
| PSP adapter          | payment partner integration, only technical |

## State label rules

Public status labels should explain what is happening and what the user can do next.

Good examples:

* Awaiting payment
* Payment confirmed
* Awaiting delivery
* Delivery confirmation required
* Release requested
* Payment released
* Refund requested
* Payment refunded
* Dispute opened
* Under review
* Cancelled
* Expired
* Failed

Avoid labels that expose internal implementation:

* PSP callback received
* Provider webhook pending
* Ledger posted
* Reconciliation mismatch
* Outbox failed
* Instruction dispatched
* Adapter timeout

## Action label rules

User-facing actions should describe what the user is doing, not what Arkhe is doing internally.

Good examples:

* Confirm delivery
* Release payment
* Request refund
* Open dispute
* View transaction proof
* Check payment status

Avoid:

* Dispatch release instruction
* Trigger provider adapter
* Resolve escrow state
* Reconcile ledger
* Emit webhook
* Post ledger entry

## Copy rules

* Use PSP, partner, buyer and seller only when role clarity matters.
* Avoid exposing provider internals in user-facing screens.
* Prefer state labels that explain what the user can do next.
* Keep technical evidence in secondary detail, not in the primary action label.
* Never imply that Arkhe holds, safeguards or moves funds.
* Mention the PSP or authorized payment partner when discussing money movement.
* In commercial material, present native app, co-branded flow and protected payment link as implementation models, not separate engines.
* In technical material, use precise terms such as instruction, webhook, reconciliation and non-custodial when needed.

## Standard short descriptions

### For end users

> This is a protected payment. The payment is processed by the authorized payment partner. The transaction is released or refunded according to the protected payment rules.

### For merchants or platforms

> Arkhe helps you offer protected payments through your own customer experience while the PSP or authorized payment partner handles the money movement.

### For PSPs and banks

> Arkhe is a non-custodial escrow orchestration engine. It controls lifecycle, instructions, events, ledger, audit and reconciliation while the PSP executes the financial movement.

### For technical integration

> Arkhe integrates through APIs and webhooks. The partner creates the escrow, the PSP confirms funding and execution events, and Arkhe emits lifecycle events plus release or refund instructions.
