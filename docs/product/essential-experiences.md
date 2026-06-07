# Essential Implementation Models

Arkhe Core is one escrow orchestration engine. PSPs, banks and partner platforms can implement that engine through different customer-facing models depending on their ecosystem, speed of rollout and desired level of control.

These models are not separate engines. They reuse the same core lifecycle, state machine, payment instructions, webhooks, ledger, audit trail and reconciliation capabilities.

## Summary

| Model                  | Who controls the UX                      | Who executes payment                    | Best fit                                                                                                       |
| ---------------------- | ---------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| PSP Native App         | PSP or partner                           | PSP, bank or authorized payment partner | Deep integration inside an existing app, wallet, checkout, portal or backoffice.                               |
| Co-branded Experience  | PSP/partner with Arkhe-supported flow    | PSP, bank or authorized payment partner | Faster validation or launch with a dedicated protected payment journey.                                        |
| Protected Payment Link | PSP, partner or merchant-facing platform | PSP, bank or authorized payment partner | Shareable protected payment flow for merchants, sellers, invoices, assisted sales or marketplace transactions. |

The recommended validation path is to prove the engine through an API-first sandbox, then choose the implementation model for the first commercial pilot.

## A. PSP Native App

**Definition**: the PSP implements the protected payment experience inside its own app, wallet, checkout, portal or internal system while Arkhe runs the escrow lifecycle behind the scenes.

This is the strongest model for PSPs and banks that already own the customer relationship and want full control of the user experience.

**Use when**

* the PSP already owns the customer session;
* the PSP wants full visual and operational control;
* compliance, authentication and support should remain in PSP systems;
* the protected payment feature must feel native inside the PSP ecosystem;
* the PSP has technical capacity to integrate APIs and webhooks.

**Controls UX**

* PSP or partner.

**Executes payment**

* PSP, bank or authorized payment partner.

**Arkhe provides**

* escrow lifecycle orchestration;
* deterministic state machine;
* payment instructions;
* release, refund, dispute and cancellation logic;
* provider and partner events;
* webhooks;
* technical ledger;
* audit trail;
* reconciliation;
* public status mapping.

**Typical flow**

1. Buyer, seller, merchant or platform starts a protected payment inside the PSP environment.
2. The PSP backend calls Arkhe to create the escrow.
3. Arkhe returns the escrow state and required payment instruction.
4. The PSP executes funding in its own regulated environment.
5. The PSP sends confirmation to Arkhe through webhook or provider event.
6. Arkhe marks the escrow as funded or funds secured.
7. Delivery, confirmation, release, refund or dispute events move the lifecycle forward.
8. Arkhe emits a technical release or refund instruction.
9. The PSP executes the financial movement.
10. Arkhe records ledger, audit and reconciliation evidence.

**Minimum screens**

* create protected payment;
* transaction status;
* delivery or confirmation step;
* release/refund/dispute status;
* receipt or proof view.

**Minimum integration**

* create escrow API;
* get escrow/status API;
* provider webhook into Arkhe;
* partner webhook from Arkhe;
* release/refund instruction handling;
* reconciliation job or endpoint;
* idempotency handling.

**MVP minimum**

* one PSP or sandbox PSP adapter;
* one protected flow;
* one funding path;
* one release path;
* one refund path;
* public status labels;
* audit and reconciliation visibility.

**Out of scope for first validation**

* native mobile SDK;
* embedded UI components;
* advanced white-label customization;
* Arkhe-owned wallet or account;
* complex dispute center;
* multiple PSP adapters at once.

## B. Co-branded Experience

**Definition**: a dedicated protected payment journey with configurable branding, launched by a PSP, bank or partner platform. The PSP or authorized payment partner remains the financial executor while Arkhe powers the escrow lifecycle.

This model is useful when the partner wants to validate or launch faster without fully rebuilding the flow inside the main app.

**Use when**

* the PSP or partner wants a faster route to market;
* the main app release cycle is slow;
* the partner wants a dedicated protected payment flow;
* the experience can be launched as a separate web journey, mini-app or module;
* the partner accepts a controlled UX boundary.

**Controls UX**

* PSP/partner, with Arkhe-supported flow and configurable branding.

**Executes payment**

* PSP, bank or authorized payment partner.

**Arkhe provides**

* same escrow state machine as the native model;
* same payment instruction model;
* same provider event handling;
* same partner webhooks;
* same audit and reconciliation trail;
* optional reference flow patterns.

**Typical flow**

1. User enters the protected payment journey from the PSP app, partner portal or campaign entry point.
2. The co-branded surface creates or resumes an escrow through Arkhe.
3. Payment is executed through the PSP or authorized payment partner.
4. Arkhe receives funding and lifecycle events.
5. The co-branded surface displays state, next action and proof.
6. Release, refund or dispute is processed through Arkhe and executed financially by the PSP.

**Minimum screens**

* protected payment intro;
* transaction details;
* payment status;
* delivery or confirmation step;
* release/refund/dispute status;
* receipt or proof.

**Minimum integration**

* session or escrow creation from partner backend;
* PSP payment execution handoff;
* lifecycle callbacks;
* partner webhooks;
* return/deep link handling;
* branding configuration.

**MVP minimum**

* one partner brand;
* one protected payment flow;
* one PSP or sandbox PSP adapter;
* one release path;
* one refund path;
* status and proof page.

**Out of scope for first validation**

* full white-label platform;
* advanced theme builder;
* multi-brand management;
* consumer account system owned by Arkhe;
* generic checkout unrelated to escrow lifecycle.

## C. Protected Payment Link

**Definition**: a shareable entry point that starts or opens a protected payment flow. The buyer opens the link, pays through the PSP or authorized payment partner, and Arkhe controls the escrow lifecycle.

A QR code can be treated as a presentation format for the same link. It does not need to be a separate product in the first validation phase.

**Use when**

* the flow must be shareable;
* merchants, sellers or agents need a simple way to request protected payment;
* the partner wants to support invoices, social commerce, assisted sales or marketplace transactions;
* the PSP wants a fast commercial pilot without deep native app changes;
* offline-to-online entry may be useful later.

**Controls UX**

* PSP, partner platform or merchant-facing product.

**Executes payment**

* PSP, bank or authorized payment partner.

**Arkhe provides**

* escrow lifecycle;
* link/session status association;
* payment instruction state;
* release/refund/dispute logic;
* partner webhooks;
* ledger;
* audit trail;
* reconciliation.

**Typical flow**

1. Seller, merchant, agent or platform creates a protected payment request.
2. Arkhe or the partner backend creates the escrow and associates it with a link/session.
3. The link is shared with the buyer.
4. The buyer opens the link and sees transaction details.
5. The buyer pays through the PSP or authorized payment partner.
6. Arkhe receives funding confirmation.
7. Delivery, confirmation, release, refund or dispute follows the same core lifecycle.
8. PSP executes the final financial movement.
9. Arkhe records audit and reconciliation evidence.

**Minimum screens**

* payment request details;
* payment status;
* delivery/release/refund/dispute status;
* expired link state;
* receipt or proof page.

**Minimum integration**

* create protected payment request;
* create or map link/session token;
* open status endpoint;
* PSP payment handoff;
* provider webhook;
* partner webhook;
* expiration policy.

**MVP minimum**

* signed token or server-side session mapping;
* TTL/expiration;
* one protected payment flow;
* one PSP or sandbox PSP adapter;
* status page;
* release and refund path.

**Out of scope for first validation**

* QR rendering as a separate product;
* public consumer account;
* advanced merchant dashboard;
* open-ended public checkout;
* multiple payment methods unless required by the pilot.

## How to choose the first pilot model

Use this decision rule:

| Situation                                            | Recommended model                       |
| ---------------------------------------------------- | --------------------------------------- |
| PSP wants full ownership of the customer experience  | PSP Native App                          |
| PSP wants fast validation without a full app release | Co-branded Experience                   |
| Partner wants shareable protected payment requests   | Protected Payment Link                  |
| Marketplace wants escrow inside its own checkout     | PSP Native App or Co-branded Experience |
| Merchant/social commerce use case                    | Protected Payment Link                  |
| Bank-grade institutional validation                  | PSP Native App                          |

For the first validation, Arkhe should not attempt to fully implement every model. The correct approach is:

1. prove the engine through API and sandbox;
2. document all implementation models clearly;
3. build one primary demo path;
4. use lightweight prototypes or flow diagrams for the other models;
5. let the pilot agreement choose the first production implementation.

## What remains the same across all models

Regardless of implementation model, Arkhe Core provides:

* escrow creation;
* idempotency;
* lifecycle state machine;
* payment instructions;
* provider webhook ingestion;
* partner webhook delivery;
* release/refund/dispute logic;
* technical ledger;
* audit trail;
* reconciliation;
* partner isolation;
* non-custodial operating model.

## What the PSP or authorized payment partner always controls

Regardless of implementation model, the PSP, bank or authorized payment partner controls:

* customer/payment account;
* KYC/KYB;
* financial authentication;
* payment execution;
* fund holding, where applicable;
* release execution;
* refund execution;
* settlement;
* regulated reporting;
* financial compliance obligations.

## Validation message

Arkhe does not force one customer experience. Arkhe provides the escrow engine. A PSP or partner can implement that engine inside an existing app, through a co-branded journey or through protected payment links.

The validation should prove the engine first. The implementation model should then be selected based on the partner’s ecosystem, go-to-market strategy and integration capacity.
