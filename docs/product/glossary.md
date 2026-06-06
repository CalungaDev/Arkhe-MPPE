# Technical Glossary

| Term | Short definition | Does not mean | Used by |
| --- | --- | --- | --- |
| Arkhe Core | Escrow orchestration engine for protected payment flows. | A PSP, wallet, or custodian. | Technical, PSP, partner |
| PSP | Regulated payment service provider or equivalent executor. | Arkhe itself. | Technical, PSP, partner |
| payment executor | The entity that actually moves funds. | A UX layer or workflow engine. | Technical, PSP |
| partner | The direct Arkhe customer integrating the core. | The final buyer or seller. | Technical, PSP, partner |
| merchant | The seller or commercial beneficiary in the flow. | The payment executor. | Technical, partner, user final |
| buyer | The party that initiates payment in the protected flow. | The platform operator. | Partner, user final |
| seller | The party that fulfills and receives release. | The PSP or Arkhe. | Partner, user final |
| escrow | Protected transaction container with lifecycle rules. | Money held by Arkhe. | Technical, partner |
| protected payment | Payment with conditional release, refund and dispute rules. | A normal card checkout. | Technical, partner, user final |
| non-custodial | Arkhe does not hold client funds. | No money flow exists. | Technical, PSP, partner |
| payment instruction | Technical request sent to the PSP executor. | A completed payment. | Technical only |
| PSP adapter | Translation layer between Arkhe and one PSP. | Core business logic. | Technical only |
| PSP event | Raw authoritative event from the PSP. | A user-facing status. | Technical, PSP |
| normalized event | Provider-neutral event used by Arkhe. | Raw provider payload. | Technical only |
| release | Request to allow funds to move to the beneficiary. | Arkhe moving money directly. | Technical, partner, user final |
| refund | Return flow requested for the buyer. | A guaranteed instant reversal. | Technical, partner, user final |
| dispute | Exception flow where the protected payment is contested. | A failed payment only. | Technical, partner, user final |
| logical ledger | Technical record of flow movements and evidence. | A bank statement or accounting ledger. | Technical only |
| audit trail | Traceable record of actions, events and decisions. | A marketing receipt. | Technical, PSP, partner |
| reconciliation | Matching Arkhe state with executor evidence. | Customer support chat. | Technical, PSP, partner |
| webhook | HTTP callback carrying an operational event. | A guarantee that funds moved. | Technical only |
| idempotency | Repeated requests produce one outcome. | Automatic success. | Technical only |
| reference/demo surface | Controlled surface used to explain or validate the product. | The core product itself. | Technical, partner |
| hosted experience | Arkhe-hosted surface controlled by Arkhe lifecycle logic. | A full native PSP app. | Technical, partner |
| native experience | PSP-owned UX powered by Arkhe behind the scenes. | Arkhe-owned app. | Technical, PSP, partner |
| payment link | Shareable link that opens a protected payment flow. | A general checkout page. | Technical, partner, user final |
| QR protected payment | QR entry into a protected payment flow. | A new wallet feature. | Technical, partner, user final |
