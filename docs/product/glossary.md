# Technical Glossary

This glossary defines the terms used across Arkhe product, PSP integration and partner validation documents.

The main boundary is:

Arkhe controls the protected payment lifecycle. The PSP, bank or authorized payment partner executes the financial movement.

## Glossary

| Term                        | Short definition                                                                                                             | Does not mean                                                           | Used by                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------- |
| Arkhe Core                  | Non-custodial escrow orchestration engine for protected payment flows.                                                       | A PSP, wallet, bank, custodian, settlement system or payment processor. | Technical, PSP, partner      |
| Escrow orchestration        | Control of lifecycle states, rules, instructions, events, audit and reconciliation for a protected payment.                  | Holding money directly or operating a regulated escrow account.         | Technical, PSP, partner      |
| Protected payment           | A payment flow with conditional release, refund and dispute rules.                                                           | A normal checkout without lifecycle control.                            | Technical, partner, end user |
| Escrow                      | Protected transaction container with lifecycle rules and evidence.                                                           | Money held by Arkhe.                                                    | Technical, PSP, partner      |
| Non-custodial               | Arkhe does not receive, hold or move third-party funds.                                                                      | No payment flow exists or no financial institution is involved.         | Technical, PSP, partner      |
| PSP                         | Payment service provider or equivalent authorized payment institution that executes payment operations.                      | Arkhe itself.                                                           | Technical, PSP, partner      |
| Bank                        | Licensed financial institution that may execute, hold or settle funds depending on the operating model.                      | Arkhe itself.                                                           | Technical, PSP, partner      |
| Authorized payment partner  | PSP, bank, wallet provider, gateway or regulated infrastructure authorized to execute the relevant financial movement.       | A generic software vendor without payment authority.                    | Technical, PSP, partner      |
| Financial executor          | The entity that actually receives, holds, releases, refunds or settles funds when applicable.                                | A UX layer or workflow engine.                                          | Technical, PSP               |
| Commercial partner          | Marketplace, platform, merchant network, app or business that owns the customer relationship or use case.                    | The regulated financial executor unless it is also licensed.            | Partner, PSP, commercial     |
| Partner                     | The direct Arkhe customer or integrator. It may be a PSP, bank, platform, marketplace or other business.                     | Always the final buyer or seller.                                       | Technical, PSP, partner      |
| Marketplace                 | Platform connecting buyers and sellers and potentially offering protected payments through a PSP.                            | A PSP unless licensed or operating through one.                         | Partner, commercial          |
| Merchant                    | Seller, business or commercial beneficiary in the protected payment flow.                                                    | The payment executor by default.                                        | Technical, partner, end user |
| Buyer                       | Party that initiates or funds the protected payment.                                                                         | The platform operator.                                                  | Partner, end user            |
| Seller                      | Party that fulfills the commercial obligation and may receive release.                                                       | The PSP or Arkhe.                                                       | Partner, end user            |
| Beneficiary                 | Party intended to receive funds after release.                                                                               | Arkhe.                                                                  | Technical, PSP, partner      |
| PSP Native App              | Implementation model where the PSP embeds protected payments inside its own app, wallet, portal, checkout or backoffice.     | An Arkhe-owned app.                                                     | Technical, PSP, partner      |
| Co-branded Experience       | Implementation model where a dedicated protected payment journey uses partner/PSP branding while Arkhe powers the lifecycle. | A full white-label platform or generic checkout.                        | Technical, PSP, partner      |
| Protected Payment Link      | Shareable entry point that opens or starts a protected payment flow.                                                         | A generic payment link without escrow lifecycle logic.                  | Technical, partner, end user |
| QR code                     | Optional presentation format that can point to a protected payment link.                                                     | A separate product or separate lifecycle model.                         | Partner, end user            |
| Reference/demo surface      | Controlled surface used to explain, test or validate a protected payment flow.                                               | The final product experience for every partner.                         | Technical, partner           |
| Hosted surface              | Web-based implementation that may support a co-branded protected payment journey.                                            | A replacement for the PSP app or a generic checkout.                    | Technical, partner           |
| Payment instruction         | Technical request generated by Arkhe for the PSP or authorized executor to perform a financial action.                       | A completed payment or money movement by Arkhe.                         | Technical only               |
| Deposit/funding instruction | Technical request or expected action for funds to be placed, reserved or confirmed by the financial executor.                | Funds entering Arkhe.                                                   | Technical, PSP               |
| Release instruction         | Technical request asking the financial executor to release funds to the beneficiary.                                         | Arkhe paying the seller directly.                                       | Technical, PSP               |
| Refund instruction          | Technical request asking the financial executor to return funds according to the protected payment rules.                    | Arkhe refunding the buyer directly.                                     | Technical, PSP               |
| Payment execution           | Actual money movement performed by the PSP, bank or authorized payment partner.                                              | A state transition inside Arkhe.                                        | Technical, PSP               |
| Funding confirmation        | Event confirming that the payment partner has confirmed funds, reservation or equivalent funding state.                      | Proof that Arkhe holds the money.                                       | Technical, PSP, partner      |
| Release                     | Lifecycle action where funds become eligible to move to the beneficiary through the financial executor.                      | Arkhe moving money directly.                                            | Technical, partner, end user |
| Refund                      | Lifecycle action where funds are returned or requested to be returned through the financial executor.                        | A guaranteed instant reversal by Arkhe.                                 | Technical, partner, end user |
| Dispute                     | Exception flow where the protected payment is contested or requires review before release/refund.                            | A failed payment only.                                                  | Technical, partner, end user |
| Cancellation                | Closure of a protected payment flow before completion, according to allowed lifecycle rules.                                 | A refund after confirmed settlement unless supported by the executor.   | Technical, partner, end user |
| Expiration                  | State where a required action was not completed within the configured time window.                                           | A financial failure by itself.                                          | Technical, partner, end user |
| PSP adapter                 | Translation layer between Arkhe and one PSP/provider API or sandbox provider.                                                | Core business logic or a customer-facing product.                       | Technical only               |
| Provider                    | External system that executes or reports payment activity.                                                                   | Arkhe itself.                                                           | Technical, PSP               |
| Provider event              | Raw or authoritative event from the PSP/provider.                                                                            | A user-facing status.                                                   | Technical, PSP               |
| Normalized event            | Provider-neutral event used by Arkhe after mapping external provider data.                                                   | Raw provider payload.                                                   | Technical only               |
| Webhook                     | HTTP callback carrying an operational event between systems.                                                                 | A guarantee that funds moved.                                           | Technical only               |
| Partner webhook             | Event sent by Arkhe to a partner, PSP or platform system.                                                                    | A provider confirmation by itself.                                      | Technical only               |
| Provider webhook            | Event sent by a PSP/provider into Arkhe.                                                                                     | A public user notification.                                             | Technical only               |
| Inbox                       | Internal mechanism for receiving and deduplicating inbound provider or partner events.                                       | Email inbox or customer support inbox.                                  | Technical only               |
| Outbox                      | Internal mechanism for reliably dispatching events or commands outside the database transaction.                             | A user notification center.                                             | Technical only               |
| Idempotency                 | Repeated equivalent requests produce one intended outcome.                                                                   | Automatic success or duplicate processing.                              | Technical only               |
| State machine               | Defined lifecycle model that controls which transitions are allowed.                                                         | A visual workflow only.                                                 | Technical, PSP               |
| Logical ledger              | Technical record of lifecycle movements, instructions and evidence.                                                          | A bank statement, regulated ledger or accounting ledger.                | Technical only               |
| Audit trail                 | Traceable record of actions, events and decisions in the protected payment lifecycle.                                        | A marketing receipt.                                                    | Technical, PSP, partner      |
| Reconciliation              | Matching Arkhe state and records against executor/provider evidence.                                                         | Customer support chat or manual reporting only.                         | Technical, PSP, partner      |
| Public status               | Simplified label shown to users or partners based on internal state.                                                         | Complete internal state or provider payload.                            | Partner, end user            |
| Proof/receipt               | User or partner-facing summary of final status and key evidence.                                                             | Regulated bank statement unless issued by the financial executor.       | Partner, end user            |
| Sandbox                     | Controlled environment for validating flows without real financial movement.                                                 | Production payment processing.                                          | Technical, PSP, partner      |
| Pilot                       | Limited validation with defined scope, partner, flow, success criteria and timeline.                                         | Full commercial rollout.                                                | PSP, partner, commercial     |
| Production integration      | Live deployment with a selected partner, financial executor, contracts, security controls and operating procedures.          | A demo or documentation-only exercise.                                  | PSP, partner, commercial     |

## Preferred naming

Use these terms consistently:

| Avoid                     | Use                                         |
| ------------------------- | ------------------------------------------- |
| Hosted WebView Experience | Co-branded Experience                       |
| Payment Link / QR         | Protected Payment Link                      |
| QR protected payment      | QR code for a protected payment link        |
| Surface                   | Implementation model                        |
| Arkhe payment             | Protected payment powered by Arkhe          |
| Arkhe wallet              | Do not use                                  |
| Arkhe custody             | Do not use                                  |
| Arkhe payout              | Release instruction or PSP-executed release |
| Arkhe refund              | Refund instruction or PSP-executed refund   |

## Standard boundary statement

Use this statement in product and partner material:

> Arkhe Core is a non-custodial escrow orchestration engine. It controls lifecycle, technical instructions, webhooks, audit, ledger and reconciliation. The PSP, bank or authorized payment partner executes the financial movement.

## Short version for PSPs

> Arkhe is the state, rules and evidence layer for protected payments. Your PSP infrastructure remains the executor of funds.

## Short version for platforms

> Arkhe lets your platform offer protected payments through a PSP or authorized payment partner, without your platform holding or moving customer funds.
