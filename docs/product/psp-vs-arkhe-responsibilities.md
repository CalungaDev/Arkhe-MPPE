# PSP vs Arkhe Responsibilities

This document defines the operating boundary between Arkhe Core, the PSP or authorized financial executor, and the commercial partner that may own the customer experience.

Arkhe Core is non-custodial and orchestration-only. It controls the protected payment lifecycle, state machine, rules, technical instructions, webhooks, logical ledger, audit trail and reconciliation. It does not receive, hold or move third-party funds.

## Core principle

Arkhe can be used by PSPs, banks, gateways, regulated payment partners and digital platforms.

A digital platform does not need to be a PSP to use Arkhe as software. However, if that platform is not licensed to provide payment services, the financial movement must be executed by a PSP, bank or authorized payment partner.

The correct operating model is:

```text
Customer experience / commercial flow
        Partner, marketplace, PSP app or bank channel

Escrow orchestration / lifecycle control
        Arkhe Core

Financial execution / regulated money movement
        PSP, bank or authorized payment partner
```

## Responsibility matrix

| Area                                 | Main owner                                             | Secondary role                                                                   | Boundary note                                                                                                       | Risk if miscommunicated                                                   |
| ------------------------------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Payment license                      | PSP/bank/authorized payment partner                    | Arkhe and commercial partner align to the licensed entity                        | Arkhe does not hold, extend or replace a payment license.                                                           | Arkhe or a non-licensed partner may be mistaken for a regulated executor. |
| KYC/KYB                              | PSP/bank/authorized payment partner                    | Commercial partner may collect business data; Arkhe may store metadata           | Regulated onboarding remains with the authorized financial executor unless another legal arrangement applies.       | Compliance scope gets assigned to the wrong party.                        |
| Customer wallet/account/balance      | PSP/bank/authorized payment partner                    | None                                                                             | Arkhe does not hold customer balances or operate wallets/accounts.                                                  | Custody and safeguarding assumptions become unsafe.                       |
| Financial authentication/PIN/OTP     | PSP/bank/authorized payment partner                    | Commercial partner controls its own user session                                 | Arkhe must not authenticate financial access or approve account debits itself.                                      | Security and liability boundaries blur.                                   |
| Receiving funds                      | PSP/bank/authorized payment partner                    | None                                                                             | Arkhe never receives third-party funds.                                                                             | Arkhe may be treated as custodial infrastructure.                         |
| Holding funds                        | PSP/bank/authorized payment partner                    | None                                                                             | Any holding, safeguarding or equivalent treatment of funds sits outside Arkhe.                                      | Regulatory responsibility becomes unclear.                                |
| Moving funds                         | PSP/bank/authorized payment partner                    | Arkhe emits technical instructions                                               | The PSP or authorized executor performs actual payment movement.                                                    | Payment execution may be attributed to Arkhe.                             |
| Settlement                           | PSP/bank/authorized payment partner                    | Arkhe records outcomes                                                           | Settlement remains outside Arkhe.                                                                                   | Arkhe is treated as a settlement system.                                  |
| Chargeback, if applicable            | PSP/bank/authorized payment partner                    | Commercial partner handles customer support; Arkhe records lifecycle evidence    | Arkhe can record dispute lifecycle evidence, but does not own scheme liability.                                     | Chargeback ownership is misread.                                          |
| Merchant onboarding                  | PSP/bank/authorized payment partner                    | Commercial partner and Arkhe may provide technical/business data                 | Regulated merchant onboarding remains with the authorized entity.                                                   | A partner may expect Arkhe to replace onboarding operations.              |
| Customer experience                  | PSP, bank, marketplace, platform or commercial partner | Arkhe may provide reference flows or implementation models                       | The partner decides whether to use native app, co-branded journey or protected payment link.                        | Arkhe is mistaken for a mandatory front-end product.                      |
| Protected flow creation              | Arkhe Core                                             | PSP or commercial partner calls the API                                          | Arkhe creates the protected payment lifecycle record.                                                               | The orchestration boundary becomes unclear.                               |
| Escrow lifecycle                     | Arkhe Core                                             | PSP confirms funding and execution events                                        | Arkhe owns states, rules and transitions.                                                                           | State ownership becomes fragmented.                                       |
| Payment instructions                 | Arkhe Core                                             | PSP or authorized executor receives and executes                                 | Instructions are technical requests, not money movement by Arkhe.                                                   | Instructions may be mistaken for financial execution.                     |
| Release/refund/dispute orchestration | Arkhe Core                                             | PSP executes final financial action; partner may provide business decision input | Arkhe decides or records when to request action according to configured rules; PSP performs the financial movement. | Operational accountability is lost.                                       |
| Provider events                      | PSP/bank/authorized payment partner                    | Arkhe verifies, normalizes and stores events                                     | The PSP provides authoritative payment execution callbacks.                                                         | Teams may rely on raw provider data only or miss state drift.             |
| Partner events/webhooks              | Arkhe Core                                             | PSP or commercial partner consumes outbound notifications                        | Arkhe emits lifecycle events to the partner ecosystem.                                                              | Partner systems may not stay aligned with escrow state.                   |
| Inbound webhooks                     | PSP and Arkhe                                          | Commercial partner may also send business lifecycle events                       | Inbound webhooks must be verified, authenticated and idempotent.                                                    | Duplicate or forged events cause state drift.                             |
| Logical ledger                       | Arkhe Core                                             | PSP provides external confirmation                                               | Arkhe ledger is a technical product ledger, not a bank ledger or regulated accounting ledger.                       | Financial records are conflated with accounting or settlement records.    |
| Audit trail                          | Arkhe Core                                             | PSP and partner contribute source evidence                                       | Arkhe keeps the product evidence trail for lifecycle decisions and reconciliation.                                  | Proof becomes scattered across systems.                                   |
| Reconciliation                       | Arkhe Core                                             | PSP is a matching source                                                         | Arkhe compares internal state against executor evidence and flags mismatches.                                       | Mismatches stay hidden too long.                                          |
| Operational support                  | PSP or commercial partner                              | Arkhe supports product evidence and technical investigation                      | Frontline customer support sits with the regulated or commercial owner of the customer relationship.                | Customers contact the wrong team.                                         |
| Regulatory reporting                 | PSP/bank/authorized payment partner                    | Arkhe can provide data exports where contractually agreed                        | Arkhe does not replace statutory reporting obligations of the regulated entity.                                     | Reporting responsibility is assigned to the wrong party.                  |

## Commercial partner vs PSP

In some deployments, the commercial partner and the PSP are the same entity. For example, a PSP may embed Arkhe directly into its own app.

In other deployments, they are different entities. For example, a marketplace may offer protected payments to its users while a PSP executes the actual money movement.

In that second case, the operating model should be explicit:

| Role                                | Example                                                          | Responsibility                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Commercial partner                  | Marketplace, logistics platform, B2B platform, merchant platform | Owns customer experience, commercial rules, seller/buyer relationship and support policy.                    |
| Arkhe Core                          | Escrow orchestration engine                                      | Owns lifecycle state, technical instructions, ledger, audit, webhooks and reconciliation.                    |
| PSP/bank/authorized payment partner | Licensed payment institution, bank, gateway, wallet provider     | Owns regulated financial execution, payment accounts, KYC/KYB, authentication, settlement and fund movement. |

## Allowed positioning

Use this language:

> Arkhe is a non-custodial escrow orchestration engine. It allows PSPs, banks and digital platforms working with authorized payment partners to launch protected payment flows without building lifecycle, instruction, audit and reconciliation infrastructure from scratch.

Also acceptable:

> Arkhe controls the protected payment lifecycle. The PSP or authorized payment partner controls the money movement.

## Language to avoid

Avoid saying:

* Arkhe holds the funds.
* Arkhe moves the money.
* Arkhe is the escrow account provider.
* Arkhe replaces the PSP.
* Any company can operate escrow independently with Arkhe.
* Arkhe provides regulated payment services.
* Arkhe guarantees regulatory compliance for the partner.

Use instead:

* Arkhe orchestrates the protected payment lifecycle.
* Arkhe emits technical instructions.
* The PSP or authorized payment partner executes payment, release and refund.
* Platforms can use Arkhe through a PSP or regulated payment partner.
* The operating model depends on the partner’s jurisdiction, license status and contractual structure.

## Implementation models and responsibility impact

Arkhe supports multiple implementation models, but the responsibility boundary does not change.

| Implementation model   | UX owner                                                          | Financial executor                  | Arkhe role                                                                  |
| ---------------------- | ----------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------- |
| PSP Native App         | PSP or partner                                                    | PSP/bank/authorized payment partner | Backend escrow engine behind the PSP or partner experience.                 |
| Co-branded Experience  | PSP or commercial partner, with configurable Arkhe-supported flow | PSP/bank/authorized payment partner | Lifecycle and evidence engine behind a dedicated protected payment journey. |
| Protected Payment Link | PSP, merchant platform, marketplace or commercial partner         | PSP/bank/authorized payment partner | Escrow lifecycle engine behind a shareable payment entry point.             |

A QR code, when used, is only a presentation format for a protected payment link. It does not change the operating model.

## Validation requirement

Before any PSP or partner pilot, the following must be clear in writing:

* who owns the customer relationship;
* who is the authorized financial executor;
* who performs KYC/KYB;
* where customer funds are received or held;
* who executes release and refund;
* which system is the source of truth for payment execution;
* which system is the source of truth for escrow lifecycle;
* which webhooks are authoritative;
* who handles disputes and customer support;
* what Arkhe records for audit and reconciliation.

## Final boundary

Arkhe Core is not a payment institution, wallet, bank, custodian or settlement system.

Arkhe Core is the orchestration layer that makes protected payment flows understandable, controllable, auditable and integrable across PSP, bank and partner ecosystems.
