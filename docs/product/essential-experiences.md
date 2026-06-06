# Essential Experiences

These are the official product surfaces for Arkhe Core. WebView and Payment Link / QR are official surfaces, but still at specification stage.

## A. PSP Native Experience

**Definition**: the PSP implements the UX inside its own app or portal while Arkhe runs the protected lifecycle behind the scenes.

**Use when**
- the PSP already owns the customer session;
- the PSP wants full visual control;
- compliance and support should remain in PSP systems.

**Controls UX**
- PSP or partner.

**Executes payment**
- PSP.

**Arkhe provides**
- protected flow lifecycle;
- state machine;
- payment instructions;
- events, webhooks, audit and reconciliation;
- public status mapping.

**Minimum screens**
- create protected payment;
- status view;
- release / refund / dispute action;
- receipt or proof view.

**Public states**
- created, awaiting payment, payment confirmed, awaiting delivery, release requested, released, refund requested, refunded, dispute opened, cancelled, expired, failed.

**Allowed actions**
- open flow;
- confirm or request the next step;
- view proof and status.

**Dependencies**
- PSP adapter;
- webhook verification;
- idempotency;
- reconciliation.

**MVP minimum**
- one PSP;
- one protected flow;
- public status labels;
- one release path;
- one refund path.

**Out of scope**
- native SDK;
- embedded components;
- advanced co-branded checkout;
- wallet ownership by Arkhe.

## B. Hosted WebView Experience

**Definition**: an Arkhe-hosted experience that can be opened inside the PSP app via WebView, with configurable branding and lifecycle control.

**Use when**
- the PSP wants a hosted surface without fully building the UX;
- faster rollout is more important than full native control.

**Difference from PWA demo**
- PWA demo is a reference surface;
- Hosted WebView is a product surface specification.
- The live route for the hosted surface is separate from the PWA demo shell.

**Difference from checkout**
- it is not a generic checkout;
- it is a protected payment lifecycle surface.

**Reuses the same core**
- same escrow state machine;
- same events;
- same PSP adapter contract;
- same public status map.

**Minimum screens**
- protected payment intro;
- status page;
- release / refund / dispute state;
- proof and receipt.

**Status**
- official surface, now represented by a dedicated hosted route and MVP specification.

**Future MVP**
- theming;
- partner branding;
- deep link return;
- lifecycle callbacks;
- accessibility and mobile polish.

## C. Protected Payment Link / QR

**Definition**: a public entry point that opens a protected payment flow from a link or QR code, using the same base as Hosted WebView.

**Use when**
- the flow must be shareable;
- assisted sales or public entry is needed;
- a merchant or partner wants low-friction access.

**Cases**
- invoice payment;
- assisted commerce;
- seller-shared link;
- offline-to-online QR entry.

**Difference from WebView**
- WebView is embedded in a host app;
- Link / QR starts from a public entry point.

**Expiry**
- must expire by policy or token TTL;
- expired links show an explicit expired state.

**States shown**
- created;
- awaiting payment;
- payment confirmed;
- release requested;
- released;
- refund requested;
- refunded;
- dispute opened;
- expired;
- failed.

**Status**
- official surface, not yet a completed product implementation.

**Future MVP**
- signed token;
- TTL;
- one-time use option;
- QR rendering;
- public proof page.
