# Arkhe Core — Engineering Sprint Prompts

## Prompt base para todos os sprints

You are a senior product-minded full-stack engineer working on Arkhe Core.

Context:
Arkhe Core is a non-custodial escrow orchestration engine. Arkhe does not custody funds, hold balances, operate wallets, or move money directly. Arkhe manages escrow state, lifecycle transitions, payment instructions, provider events, reconciliation, audit evidence, partner isolation, and operational proof. The actual money movement is performed by an authorized financial executor such as a PSP, bank, or licensed payment provider.

Primary goal:
Turn `docs/` into the official product identification portal for Arkhe Core. The portal must be clear enough for PSPs, marketplaces, fintechs, banks, B2B platforms, and technical partners to understand the product, trust the model, and start integrating.

Hard constraints:

* Do not re-architect the backend.
* Do not change escrow business logic unless explicitly required.
* Do not remove working technical surfaces until they are no longer referenced.
* Do not expose Swagger as the primary API reference.
* Treat Scalar as the main API reference.
* Keep Swagger only as fallback or development reference.
* Do not claim Arkhe moves, holds, stores, releases, or custodies money.
* Use “emits payment instructions”, “tracks execution”, “reconciles provider events”, and “authorized financial executor moves funds”.
* Preserve existing routes unless there is a safe redirect.
* Avoid breaking existing tests.
* Keep the implementation simple, static, and maintainable unless the current codebase already has a docs framework.
* Before editing, inspect the current file structure and identify the real files and routes.

Expected output after implementation:

* A short engineering summary.
* Files changed.
* Any removed or hidden surfaces.
* New docs pages created.
* Manual test steps.
* Risks or TODOs.

---

# Sprint 1 — Make `docs/` the official product front door

## Objective

Transform `docs/index.html` into the official Arkhe Core product portal.

The page must immediately answer:

* What is Arkhe?
* What problem does protected escrow-style payment orchestration solve?
* Who is Arkhe for?
* What does Arkhe do?
* What does Arkhe not do?
* Where should a PSP, marketplace, fintech, or technical partner go next?

## Implementation prompt

Inspect the current project structure, especially:

* `docs/index.html`
* `src/main.ts`
* any static asset folders used by `docs/`
* `pwa/index.html`
* `playground/index.html`
* Scalar and Swagger setup
* existing documentation under `docs/`

Then update `docs/index.html` so it becomes the single official product front door for Arkhe Core.

The page should have a polished product-docs layout inspired by Stripe-level clarity, but without copying Stripe branding.

Required sections:

1. Hero:

   * Product name: Arkhe Core
   * Headline: “Non-custodial escrow orchestration for protected payment workflows.”
   * Subheadline explaining that Arkhe helps PSPs, marketplaces, fintechs, and B2B platforms coordinate protected payments without taking custody of funds.
   * Primary CTA: “Understand Arkhe”
   * Secondary CTA: “Open API Reference”

2. Problem section:

   * Title: “What escrow-style protected payments solve”
   * Explain the buyer/seller/platform trust gap.
   * Explain that protected payment flows separate agreement, condition, release decision, execution, and auditability.

3. Product section:

   * Title: “What Arkhe does”
   * Include cards for:

     * Escrow state orchestration
     * Payment instruction generation
     * Provider event reconciliation
     * Partner isolation
     * Audit evidence
     * Operational validation

4. Boundary section:

   * Title: “What Arkhe does not do”
   * Make it explicit:

     * Arkhe does not custody funds.
     * Arkhe does not hold balances.
     * Arkhe does not operate wallets.
     * Arkhe does not directly move money.
     * Arkhe is not a PSP or bank.
   * Explain that authorized financial executors perform regulated money movement.

5. Audience section:

   * PSPs
   * Marketplaces
   * Fintechs
   * Banks or financial partners
   * Technical teams

6. Navigation section:

   * Why escrow payments
   * Non-custodial model
   * Integration overview
   * Escrow lifecycle
   * Webhooks
   * Reconciliation
   * Operational readiness
   * API reference

7. Surface hierarchy section:

   * Docs Portal = official product front door
   * Buyer Demo/PWA = buyer-facing demonstration
   * Validation Console = technical proof surface
   * Scalar = main API reference
   * Swagger = fallback/developer reference only

8. Footer:

   * Repeat the non-custodial boundary in one sentence.

Visual requirements:

* Make the page feel institutional and product-grade.
* Use consistent spacing, typography, cards, and hierarchy.
* Avoid clutter.
* Avoid “demo toy” language.
* Avoid overpromising regulatory capability.
* Keep the page static if the current docs are static.

Acceptance criteria:

* Opening `docs/index.html` is enough to understand what Arkhe Core is.
* The page clearly positions Arkhe as a non-custodial orchestration layer.
* The page does not imply Arkhe moves or holds funds.
* The page links to the correct next surfaces.
* Scalar is presented as the main API reference.
* Swagger is not presented as the primary reference.
* Existing docs links are not broken where avoidable.

Manual test:

* Start the app using the existing startup flow.
* Open the docs portal.
* Confirm the first screen explains Arkhe in under 10 seconds.
* Click each CTA.
* Confirm no dead links from the new homepage.
* Confirm no language says Arkhe holds, moves, stores, or releases funds directly.

---

# Sprint 2 — Add “Why escrow payments” product education page

## Objective

Create a product education page explaining what escrow-style protected payments solve and why a PSP, marketplace, or platform would care.

## Implementation prompt

Create a new docs page for the problem Arkhe solves.

Preferred path:

* `docs/product/why-escrow.html`

If the current docs structure uses another pattern, adapt to the existing convention, but keep the page under `docs/` and make it reachable from `docs/index.html`.

Required content structure:

1. Title:
   “Why escrow-style protected payments matter”

2. Core explanation:
   Explain that many digital transactions involve trust gaps:

   * Buyers want confidence before payment is completed or released.
   * Sellers want confidence that a valid payment flow exists before delivering.
   * Platforms need enforceable state, dispute handling, audit trails, and reconciliation.
   * PSPs and financial partners need clear responsibility boundaries.

3. Compare simple payment vs protected payment:
   Create a clear comparison table:

   * Simple payment
   * Protected/escrow-style payment
     Compare:
   * Payment timing
   * Conditional release
   * State tracking
   * Dispute handling
   * Auditability
   * Reconciliation

4. Use cases:
   Add examples:

   * Marketplace order protection
   * B2B milestone payments
   * Service delivery with conditional release
   * High-value transaction workflows
   * Partner-led payment operations
   * Regulated executor plus orchestration layer

5. How Arkhe helps:
   Explain that Arkhe provides the orchestration layer:

   * escrow state
   * lifecycle transitions
   * payment instructions
   * webhooks
   * reconciliation
   * audit export
   * partner isolation

6. Boundary reminder:
   Add a clear non-custodial note:
   “Arkhe coordinates the workflow. An authorized financial executor performs the actual movement of funds.”

7. CTA section:

   * “Understand the non-custodial model”
   * “View the integration overview”
   * “Open API reference”

Acceptance criteria:

* The page explains the market problem, not only the technology.
* The language is understandable to business and technical readers.
* The page does not imply Arkhe is a custodian.
* The page is linked from `docs/index.html`.
* The page uses the same visual system as the docs homepage.

Manual test:

* Open the new page directly.
* Navigate to it from the homepage.
* Confirm all CTA links work.
* Search the page for risky language such as “Arkhe holds funds”, “Arkhe releases funds”, “Arkhe moves money”, “wallet balance”, or “custody funds”. Remove or rewrite if present.

---

# Sprint 3 — Add the non-custodial model and responsibility boundary page

## Objective

Make the Arkhe responsibility boundary impossible to misunderstand.

This page is critical for PSPs, banks, financial partners, compliance reviewers, and enterprise buyers.

## Implementation prompt

Create or update a public-facing docs page explaining Arkhe’s non-custodial model.

Preferred path:

* `docs/product/non-custodial-model.html`

Also inspect:

* `docs/architecture/product-boundaries.md`
* any existing boundary docs
* any status model docs

Use existing material where accurate, but rewrite for product clarity.

Required page structure:

1. Title:
   “The Arkhe non-custodial model”

2. One-sentence model:
   “Arkhe orchestrates protected payment workflows; authorized financial executors move the money.”

3. Responsibility table:
   Create a table with columns:

   * Capability
   * Arkhe Core
   * Financial executor / PSP / bank

   Include rows:

   * Escrow state
   * Payment instruction
   * Funds custody
   * Money movement
   * Provider execution
   * Webhook event delivery
   * Reconciliation
   * Audit evidence
   * Partner isolation
   * Compliance ownership

4. “What Arkhe does” section:

   * Records escrow state.
   * Controls lifecycle transitions.
   * Emits payment instructions.
   * Receives and processes provider events.
   * Reconciles provider execution status.
   * Produces audit evidence.
   * Enforces partner isolation.

5. “What Arkhe does not do” section:

   * Does not custody funds.
   * Does not hold balances.
   * Does not directly move money.
   * Does not operate wallets.
   * Does not replace a PSP, bank, or licensed executor.
   * Does not make unsupported claims about regulatory status.

6. Flow diagram:
   Implement a simple static visual flow using HTML/CSS:
   Partner platform → Arkhe Core → Financial executor → Payment network/provider
   Provider events → Arkhe reconciliation → Audit evidence

7. Integration note:
   Explain that partners integrate with Arkhe for orchestration and with their authorized executor for actual funds movement, depending on their operating model.

8. CTA section:

   * Integration overview
   * Escrow lifecycle
   * API reference
   * Operational readiness

Acceptance criteria:

* A PSP reviewer can understand the boundary in less than 2 minutes.
* The page is linked from the homepage.
* No language implies Arkhe performs regulated money movement.
* The table is visually readable.
* The page uses the same docs visual system.

Manual test:

* Open the page from the docs homepage.
* Verify all CTAs work.
* Search for risky claims.
* Confirm the difference between Arkhe and the financial executor is explicit.

---

# Sprint 4 — Build the partner integration overview

## Objective

Create a clear integration path for PSPs, marketplaces, fintechs, and technical partners.

The page must explain how a partner goes from understanding Arkhe to integrating escrow orchestration.

## Implementation prompt

Create a new integration overview page.

Preferred path:

* `docs/integration/overview.html`

Link it from:

* `docs/index.html`
* `docs/product/why-escrow.html`
* `docs/product/non-custodial-model.html`

Required page structure:

1. Title:
   “Integration overview”

2. Short summary:
   Explain that partners integrate with Arkhe to create and manage escrow-style protected payment workflows while a PSP, bank, or authorized executor performs actual money movement.

3. Integration lifecycle:
   Show the high-level sequence:

   * Create escrow
   * Attach commercial context
   * Confirm funding or authorization status
   * Track escrow lifecycle state
   * Emit payment instruction
   * Receive provider event
   * Reconcile execution
   * Export audit evidence

4. System roles:
   Define:

   * Partner platform
   * Arkhe Core
   * Financial executor
   * Provider webhook source
   * Operator/admin
   * Buyer/seller or payer/payee

5. API areas:
   Link to or describe:

   * Escrow API
   * Payment instructions
   * Webhooks
   * Reconciliation
   * Audit export
   * Partner/admin boundaries

6. Example integration path:
   Add a realistic step-by-step partner journey:

   * Review non-custodial model
   * Create sandbox/test partner
   * Create test escrow
   * Simulate payment/executor event
   * Observe state transition
   * Validate reconciliation
   * Export audit evidence
   * Open Scalar API reference

7. API reference CTA:
   Make Scalar the primary CTA:
   “Open API Reference”
   Do not promote Swagger as the primary API reference.

8. Developer note:
   Mention idempotency, webhooks, retries, and reconciliation as integration concerns.

Acceptance criteria:

* A technical partner can understand the integration path without reading source code.
* The page clearly separates orchestration from money movement.
* Scalar is the main API reference.
* Swagger is not used as the primary API reference.
* The page is linked from the homepage.

Manual test:

* Navigate from home to integration overview.
* Check all links.
* Confirm no route points to a missing page.
* Confirm the integration path does not imply Arkhe moves funds.

---

# Sprint 5 — Create escrow lifecycle documentation

## Objective

Create a clear lifecycle page explaining Arkhe escrow state transitions.

## Implementation prompt

Inspect the actual escrow module before writing this page.

Relevant areas to inspect:

* `src/modules/escrow`
* status/state machine files
* transition use cases
* tests covering escrow state transitions
* `docs/domain/status-model.md`

Then create or update:

* `docs/integration/escrow-lifecycle.html`

The page must reflect the actual implemented lifecycle. Do not invent statuses or transitions that are not supported by the code.

Required page structure:

1. Title:
   “Escrow lifecycle”

2. Model summary:
   Explain that Arkhe tracks escrow state and validates lifecycle transitions. It does not custody or directly release funds.

3. State diagram:
   Add a static visual diagram using HTML/CSS or a simple readable list.
   Use only real statuses from the codebase.

4. Transition table:
   Columns:

   * From state
   * Event/action
   * To state
   * Who/what triggers it
   * Operational note

5. Payment instruction relationship:
   Explain when a payment instruction is emitted and how it relates to executor-side money movement.

6. Provider event relationship:
   Explain how provider events/webhooks affect state or reconciliation.

7. Failure/dispute/cancellation handling:
   Use only actual supported states and behavior.
   If the implementation has TODOs, document them as implementation notes, not as completed capabilities.

8. CTA section:

   * Integration overview
   * Webhooks
   * Reconciliation
   * API reference

Acceptance criteria:

* The lifecycle page matches the actual code.
* No invented state appears in the docs.
* The page is useful for both product and engineering readers.
* It explains the distinction between escrow state and funds movement.
* It is linked from the homepage and integration overview.

Manual test:

* Compare documented statuses against actual code.
* Compare documented transitions against tests or state machine implementation.
* Search the page for risky custody language.
* Confirm links work.

---

# Sprint 6 — Create webhooks and reconciliation partner docs

## Objective

Document the operational integration surfaces that make Arkhe credible for real PSP and marketplace workflows.

## Implementation prompt

Inspect the actual modules before writing:

* `src/modules/webhooks`
* `src/modules/reconciliation`
* related tests
* any webhook inbox/outbox implementation
* retry/dispatcher/worker files
* provider event models
* reconciliation services

Then create or update:

* `docs/integration/webhooks.html`
* `docs/integration/reconciliation.html`

Use only behavior actually implemented in the codebase.

For `webhooks.html`, include:

1. What webhooks are used for.
2. Difference between inbound provider events and outbound partner notifications, if both exist.
3. Inbox/outbox model, if implemented.
4. Retry behavior, if implemented.
5. Idempotency/deduplication expectations.
6. Event ordering caveats.
7. Security notes.
8. Example event flow.
9. Links to API reference.

For `reconciliation.html`, include:

1. What reconciliation solves.
2. Why provider execution state must be reconciled with Arkhe state.
3. Reconciliation lifecycle.
4. Failure or mismatch examples.
5. Audit relationship.
6. Operator/admin visibility, if implemented.
7. Links to operational readiness and API reference.

Acceptance criteria:

* Docs reflect actual implemented behavior.
* Docs explain why webhooks and reconciliation matter commercially.
* Docs are understandable to PSP technical teams.
* No unsupported claims about guaranteed delivery, settlement, or custody.
* Pages are linked from homepage and integration overview.

Manual test:

* Compare docs against actual modules.
* Verify link graph.
* Search for overclaims.
* Confirm pages render cleanly.

---

# Sprint 7 — Create operational readiness page

## Objective

Show PSPs, marketplaces, and enterprise partners that Arkhe is operationally serious, not just a demo.

## Implementation prompt

Inspect the codebase for real operational features:

* idempotency
* throttling
* Redis usage
* Postgres/Prisma usage
* audit export
* webhook retries
* inbox/outbox
* reconciliation
* partner isolation
* admin boundaries
* safety controls
* observability/logging
* workers
* secrets management

Relevant files may include:

* `src/app.module.ts`
* `src/main.ts`
* `src/modules/audit-export`
* `src/modules/reconciliation`
* `src/modules/webhooks`
* `src/modules/escrow`
* `src/modules/payment-instruction`
* config/secrets modules
* test files

Create:

* `docs/operations/readiness.html`

Required page structure:

1. Title:
   “Operational readiness”

2. Summary:
   Explain that Arkhe is designed for operationally controlled protected payment workflows.

3. Readiness capabilities:
   Use cards or table:

   * Idempotent operations
   * Escrow state validation
   * Payment instruction traceability
   * Webhook inbox/outbox
   * Retry and dispatch
   * Reconciliation
   * Audit export
   * Partner isolation
   * Safety controls
   * Runtime dependencies

4. Runtime dependencies:
   Clearly explain that Postgres and Redis are real runtime dependencies if that is accurate in the current code.
   Do not describe them as optional if the app requires them.

5. Failure handling:
   Explain common failure areas:

   * duplicate events
   * delayed provider events
   * failed dispatch
   * mismatched execution state
   * retry exhaustion
   * audit review

6. Trust boundary:
   Repeat:
   “Arkhe provides operational control and evidence. The authorized financial executor performs money movement.”

7. CTA section:

   * Reconciliation
   * Webhooks
   * Audit export
   * API reference

Acceptance criteria:

* The page makes Arkhe feel operationally credible.
* Every listed capability exists in the current codebase.
* Any partial capability is described honestly.
* The page is linked from homepage and integration overview.
* No unsupported production certification claims are made.

Manual test:

* Verify each capability against code.
* Remove or soften anything not implemented.
* Check all links.
* Confirm the page reads well for a PSP technical reviewer.

---

# Sprint 8 — Reduce public surface noise

## Objective

Simplify the visible product hierarchy.

The public product should not look like five competing entry points.

## Implementation prompt

Inspect:

* `setup.bat`
* `src/main.ts`
* static mounts
* docs homepage links
* PWA links
* playground links
* Scalar route
* Swagger route
* environment flags controlling docs/API references

Then implement a cleaner public hierarchy:

Official hierarchy:

* `docs/` = official product front door
* Scalar = main API reference
* `pwa/` = buyer-facing demo
* `playground/` = technical validation console
* Swagger = fallback/development reference only

Required changes:

1. Update `setup.bat`:

   * It should open only the docs portal by default.
   * Do not auto-open PWA, playground, Swagger, and Scalar in separate windows.
   * Optionally print the additional URLs in the terminal as secondary links.

2. Update docs homepage:

   * Link to PWA as “Buyer-facing Demo”.
   * Link to playground as “Technical Validation Console”.
   * Link to Scalar as “API Reference”.
   * Do not promote Swagger.

3. Update labels inside PWA if needed:

   * Make it clear it is a demo powered by Arkhe Core.
   * It should not appear to be the core product itself.

4. Update labels inside playground if needed:

   * Rename or label it as “Technical Validation Console”.
   * Make it clear it is a proof surface for testing mechanics.

5. Swagger handling:

   * Keep it available only as fallback/development reference if the current architecture supports that.
   * If there is an environment flag, use it.
   * Do not delete Swagger unless it is provably unused and the team agrees.

Acceptance criteria:

* Startup opens the docs portal first and only.
* A new viewer sees one official front door.
* PWA and playground are subordinate surfaces.
* Scalar is the main API reference.
* Swagger is hidden from primary navigation.
* No backend routes are accidentally broken.

Manual test:

* Run `setup.bat`.
* Confirm only docs portal opens automatically.
* From docs, navigate to PWA, playground, and Scalar.
* Confirm Swagger is not promoted in the main portal.
* Confirm existing dev access still works if enabled.

---

# Sprint 9 — Visual system unification across docs, PWA, and console

## Objective

Make Arkhe feel like one product even when users move between portal, demo, and validation console.

## Implementation prompt

Inspect:

* `docs/index.html`
* docs CSS/assets
* `pwa/index.html`
* PWA CSS/assets
* `playground/index.html`
* playground CSS/assets

Implement a lightweight shared visual identity without overengineering.

Required changes:

1. Define shared product language:

   * Product name: Arkhe Core
   * Main phrase: “Non-custodial escrow orchestration”
   * Boundary phrase: “Arkhe orchestrates. Authorized financial executors move funds.”

2. Add consistent top-level labels:

   * Docs Portal
   * Buyer-facing Demo
   * Technical Validation Console
   * API Reference

3. Add a small common header or identity strip where reasonable:

   * Arkhe Core
   * Surface label
   * Link back to docs portal

4. Align visual basics:

   * Similar typography
   * Similar card style
   * Similar button style
   * Similar spacing
   * Similar terminology

5. Do not rewrite the PWA or console from scratch.
   Apply minimal, safe UI improvements.

Acceptance criteria:

* Moving between docs, PWA, and console still feels like one product.
* Each surface clearly explains its role.
* Docs remain the front door.
* No functionality is broken.
* Visual improvements are minimal but meaningful.

Manual test:

* Open docs, PWA, and playground.
* Confirm each has a clear role label.
* Confirm each links back to docs.
* Confirm no visual surface appears to be a competing product.

---

# Sprint 10 — Documentation cleanup and archive

## Objective

Remove or archive outdated, duplicated, or future-state documentation that creates confusion.

## Implementation prompt

Audit the `docs/` folder.

Look for:

* duplicate explanations of Arkhe
* old product packaging language
* future-state claims
* compatibility labels
* deprecated terminology
* pages that imply Arkhe moves or holds funds
* pages that conflict with the new product portal
* pages not reachable from the new docs hierarchy

Create an archive strategy:

Preferred:

* Move outdated docs to `docs/archive/`
* Add a short `docs/archive/README.md` explaining that archived docs are historical/internal and not the official product path.

Do not delete documents unless:

* they are clearly obsolete,
* not referenced,
* not needed for tests,
* and deletion is safer than archiving.

Update links:

* Ensure `docs/index.html` links only to current docs.
* Ensure current docs do not link to archived docs unless explicitly labeled historical.
* Update any broken relative links.

Acceptance criteria:

* The main docs path is clean and current.
* Archived content is clearly separated.
* There is no conflicting product narrative in the main docs path.
* The docs portal remains enough for PSPs and partners to understand and integrate.

Manual test:

* Search docs for:

  * “future”
  * “coming”
  * “legacy”
  * “compatibility”
  * “hold funds”
  * “move money”
  * “release funds”
  * “wallet”
  * “balance”
  * “custody”
* Review each result and rewrite, archive, or justify.
* Click through the main docs path.
* Confirm no broken links.

---

# Sprint 11 — Partner guides for PSPs and marketplaces

## Objective

Create partner-specific entry pages so different audiences understand Arkhe from their own perspective.

## Implementation prompt

Create:

* `docs/partners/psp-guide.html`
* `docs/partners/marketplace-guide.html`
* optionally `docs/partners/responsibility-matrix.html`

Link them from:

* `docs/index.html`
* `docs/product/non-custodial-model.html`
* `docs/integration/overview.html`

For `psp-guide.html`, include:

1. Why PSPs care:

   * protected payment workflows
   * orchestration layer
   * operational visibility
   * reconciliation
   * audit evidence
   * partner isolation

2. How Arkhe fits:

   * PSP or financial executor moves funds
   * Arkhe coordinates states and instructions
   * Arkhe reconciles provider events
   * Arkhe produces audit evidence

3. What Arkhe does not replace:

   * PSP licensing
   * funds custody
   * payment network connectivity
   * settlement infrastructure
   * compliance obligations of the executor

4. Integration path:

   * Review boundary
   * Map provider events
   * Configure partner model
   * Validate escrow lifecycle
   * Test reconciliation
   * Review audit export
   * Open API reference

For `marketplace-guide.html`, include:

1. Why marketplaces care:

   * buyer trust
   * seller confidence
   * conditional release
   * dispute visibility
   * audit trail
   * operational support

2. How Arkhe helps:

   * stateful protected payment workflow
   * payment instructions
   * event tracking
   * reconciliation
   * partner visibility

3. Example marketplace flow:

   * Buyer starts transaction
   * Marketplace creates escrow workflow
   * Executor confirms payment/funding event
   * Seller delivers
   * Release condition is met
   * Arkhe emits instruction
   * Executor performs money movement
   * Arkhe reconciles and exports audit evidence

4. Boundary:

   * Marketplace and executor responsibilities remain explicit.

Acceptance criteria:

* PSP and marketplace readers each get a tailored path.
* Both pages reinforce the same core Arkhe model.
* Both pages avoid custody and money movement overclaims.
* Both link to integration overview and API reference.

Manual test:

* Open both pages.
* Confirm they are not duplicate generic marketing copy.
* Confirm each audience has a clear “what next” path.
* Confirm links work.

---

# Sprint 12 — Final docs QA and launch-readiness review

## Objective

Perform a final quality pass so the docs portal can be used as the official Arkhe product identification portal.

## Implementation prompt

Perform a full documentation QA pass.

Scope:

* `docs/index.html`
* `docs/product/*`
* `docs/integration/*`
* `docs/operations/*`
* `docs/partners/*`
* relevant links to PWA, playground, Scalar, and Swagger fallback

Tasks:

1. Link audit:

   * Check all internal docs links.
   * Check links to PWA, playground, Scalar.
   * Ensure Swagger is not promoted as primary API reference.

2. Language audit:
   Search for risky language:

   * “Arkhe holds funds”
   * “Arkhe moves money”
   * “Arkhe releases funds”
   * “Arkhe stores funds”
   * “wallet”
   * “balance”
   * “custody”
   * “custodial”
   * “banking”
   * “settlement”
   * “guarantee”
   * “compliance certified”
   * “licensed”

   Rewrite where needed.

3. Consistency audit:
   Ensure the same core product phrase appears consistently:
   “Arkhe Core is a non-custodial escrow orchestration engine for protected payment workflows.”

4. Audience audit:
   Confirm the portal works for:

   * PSP
   * marketplace
   * fintech
   * bank/financial partner
   * developer
   * commercial reviewer

5. Technical accuracy audit:
   Compare integration, lifecycle, webhooks, reconciliation, and operational readiness docs against actual code.

6. Surface audit:
   Confirm hierarchy:

   * Docs Portal = official front door
   * PWA = buyer-facing demo
   * Validation Console = technical proof surface
   * Scalar = main API reference
   * Swagger = fallback/dev reference

7. Deliver a final report:

   * What changed
   * What is ready
   * What remains risky
   * Recommended next sprint

Acceptance criteria:

* The docs portal can be used in a PSP or partner meeting.
* The product boundary is clear.
* The integration path is clear.
* The docs do not overclaim regulatory or financial execution capability.
* There are no obvious broken links in the main docs path.
* The user can run the project and start from `docs/index.html`.

Manual test:

* Run the app.
* Open only the docs portal.
* Pretend to be a PSP reviewer.
* Confirm you can answer:

  * What is Arkhe?
  * What problem does it solve?
  * Does Arkhe custody funds?
  * Who moves the money?
  * How do I integrate?
  * Where is the API reference?
  * How do webhooks and reconciliation work?
  * What operational controls exist?
