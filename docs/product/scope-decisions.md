# Scope Decisions

This document defines what Arkhe should build, document and postpone during the PSP and partner validation phase.

The current goal is not to deliver every possible customer-facing experience. The current goal is to make the escrow engine understandable, demonstrable and credible enough for PSP or partner validation.

## Current strategic decision

Arkhe Core is one non-custodial escrow orchestration engine.

The engine can be implemented through three models:

* PSP Native App;
* Co-branded Experience;
* Protected Payment Link.

These are implementation models, not separate engines and not separate product lines at this stage.

The validation phase should:

1. prove the core engine through API and sandbox;
2. document all implementation models clearly;
3. demonstrate one primary integration path;
4. keep the other models as documented options or lightweight prototypes;
5. let the first PSP or partner pilot decide which model becomes the first production implementation.

## In scope now

* PSP and partner validation positioning;
* non-custodial operating model;
* PSP Native App integration model;
* Co-branded Experience integration model;
* Protected Payment Link integration model;
* clear Arkhe vs PSP vs commercial partner responsibilities;
* API-first sandbox validation;
* PSP sandbox adapter;
* escrow lifecycle state machine;
* payment instructions;
* provider webhooks;
* partner webhooks;
* audit trail;
* technical ledger;
* reconciliation;
* public status mapping;
* integration documentation;
* partner validation pack.

## Primary demo path

The primary demo path should be API-first and PSP-native.

This means the first validation should show that:

* a PSP or partner backend can create an escrow;
* Arkhe can return the required state and instruction;
* a PSP or sandbox provider can confirm funding;
* Arkhe can move the lifecycle forward;
* release or refund can be requested;
* the PSP or sandbox provider can confirm execution;
* Arkhe can emit webhooks;
* Arkhe can show ledger, audit and reconciliation evidence.

This demo can be shown through:

* API reference;
* Postman or Insomnia collection;
* sandbox partner credentials;
* simple reference screens, if helpful;
* logs, audit trail and reconciliation views.

The first demo does not need a final buyer-facing product experience.

## Documented but not fully built now

These models should be documented clearly but do not need to be fully production-ready during the first validation phase:

* Co-branded Experience;
* Protected Payment Link;
* QR code entry;
* partner-specific branding;
* buyer/seller public proof page;
* advanced hosted sessions;
* merchant self-service link generation.

The documentation should explain how each model works, who controls UX, who executes payment, which APIs are used and how webhooks flow.

## Not building now

* native mobile SDK;
* embedded UI components;
* advanced co-branded checkout;
* advanced white-label suite;
* standalone payment app;
* Arkhe-owned wallet;
* Arkhe-owned customer account;
* direct fund custody;
* PSP replacement;
* generic checkout unrelated to escrow lifecycle;
* full merchant dashboard;
* advanced dispute center;
* multi-PSP production routing;
* QR as a separate product;
* consumer app as a primary product.

## Product boundaries

| Area                   | Decision                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| Core engine            | Build and validate now.                                                                       |
| PSP Native App model   | Document and use as the primary validation path.                                              |
| Co-branded Experience  | Document now; build only if selected for pilot.                                               |
| Protected Payment Link | Document now; build only if selected for pilot or if needed for faster commercial validation. |
| QR                     | Treat as a format for protected links, not a separate product.                                |
| PWA/reference surface  | Use as a demo or reference only, not as the main product.                                     |
| Hosted/WebView surface | Treat as a possible co-branded implementation model, not the default product.                 |
| SDK                    | Postpone unless required by an integration partner.                                           |
| Dashboard              | Keep minimal and operational; postpone full commercial dashboard.                             |

## What must be ready for validation

Before approaching a PSP or serious partner, Arkhe should have:

* a clear README;
* a clear docs portal;
* an implementation models document;
* a PSP ecosystem fit document;
* a responsibilities matrix;
* API reference;
* sandbox environment;
* sandbox partner credentials;
* one complete escrow lifecycle demo;
* provider webhook simulation;
* partner webhook example;
* release and refund example;
* audit trail example;
* reconciliation example;
* a validation-to-contract plan.

## What can be shown as future capability

The following can be presented as supported by the engine but not yet the primary build target:

* protected payment links;
* QR entry;
* co-branded buyer/seller flow;
* merchant self-service tools;
* partner branding;
* proof pages;
* advanced dispute workflows;
* native SDKs.

Use careful language:

> The engine supports this implementation model. The first pilot will define whether this is the model we implement first.

Do not say:

> All customer-facing models are already complete.

## Why this scope is important

Trying to fully build native app integration, co-branded flows, protected links, QR, merchant dashboard, SDKs and dispute center before validation would slow the project and create unnecessary confusion.

A PSP or partner first needs to understand:

* where Arkhe fits in its ecosystem;
* who owns the customer experience;
* who executes the money movement;
* how the lifecycle works;
* how integration happens;
* what the first pilot would require.

Once that is clear, the selected implementation model can be built with the partner instead of guessed in advance.

## Final decision

Arkhe will validate the escrow engine first.

The three implementation models will be documented clearly.

Only one primary demo path needs to be complete before partner validation.

The first signed pilot or integration agreement will decide which customer-facing model receives production implementation first.
