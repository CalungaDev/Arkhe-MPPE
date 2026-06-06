# PSP vs Arkhe Responsibilities

This document defines the boundary between the regulated payment partner and Arkhe Core.

| Area | Main owner | Secondary role | Boundary note | Risk if miscommunicated |
| --- | --- | --- | --- | --- |
| Payment license | PSP | Arkhe informs flow rules | Arkhe does not hold or extend a payment license. | Arkhe may be mistaken for a regulated executor. |
| KYC/KYB | PSP | Partner supplies business data | Arkhe may store metadata, but it does not perform regulated onboarding. | Compliance scope gets assigned to the wrong party. |
| Wallet / account / balance | PSP | None | Arkhe does not hold customer balances or operate a wallet. | Custody and safeguarding assumptions become unsafe. |
| Financial auth / PIN / OTP | PSP | Partner controls user session | Arkhe must not authenticate financial access itself. | Security and liability boundaries blur. |
| Financial execution | PSP | Arkhe issues instructions | The PSP executes the actual payment action. | Payment movement may be attributed to Arkhe. |
| Settlement | PSP | Arkhe records outcomes | Settlement remains outside Arkhe. | Arkhe is treated as a settlement system. |
| Chargeback, if applicable | PSP | Partner handles customer support | Arkhe can record the dispute lifecycle, but not own scheme liability. | Chargeback ownership is misread. |
| Merchant onboarding | PSP | Partner / Arkhe provide technical data | Regulated onboarding remains with the PSP. | A partner may expect Arkhe to replace onboarding operations. |
| Protected flow creation | Arkhe | PSP consumes the flow | Arkhe creates the protected payment lifecycle. | The orchestration boundary becomes unclear. |
| Escrow lifecycle | Arkhe | PSP confirms funding and execution | Arkhe owns states, rules and transitions. | State ownership becomes fragmented. |
| Payment instructions | Arkhe | PSP receives and executes | Instructions are technical, not financial movement. | Instructions may be mistaken for money movement. |
| Release / refund / dispute orchestration | Arkhe | PSP executes final money action | Arkhe decides when to request action; PSP performs it. | Operational accountability is lost. |
| Events | Arkhe | PSP supplies authoritative callbacks | Arkhe normalizes and persists event history. | Teams may rely on raw provider data only. |
| Webhooks | PSP and Arkhe | Partner consumes outbound notifications | Inbound webhooks must be verified and idempotent. | Duplicate or forged events cause state drift. |
| Logical ledger | Arkhe | PSP provides external confirmation | This is a technical ledger, not a bank ledger. | Financial records are conflated with accounting. |
| Audit trail | Arkhe | PSP contributes source evidence | Arkhe keeps the product evidence trail. | Proof becomes scattered across systems. |
| Reconciliation | Arkhe | PSP is a matching source | Arkhe compares internal state against executor evidence. | Mismatches stay hidden too long. |
| UX final | PSP / partner | Arkhe can provide hosted surfaces later | The PSP or partner owns the customer-facing product experience. | Arkhe is mistaken for a checkout provider. |
| Operational support | PSP / partner | Arkhe supports product evidence | Frontline support sits with the regulated or commercial owner. | Customers contact the wrong team. |

Arkhe Core is non-custodial, PSP-first, and orchestration-only.
