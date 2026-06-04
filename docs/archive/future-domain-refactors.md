# Future Domain Refactors

This document tracks safe changes that should be considered after Sprint 2.

## 1. Split escrow and fulfillment persistence

- Add explicit `fulfillmentStatus` persistence.
- Keep `escrowStatus` focused on financial lifecycle.
- Preserve current API compatibility through derived labels during migration.

## 2. Introduce explicit dispute entity

- Create a first-class `Dispute` model.
- Store reason, category, evidence, resolution and actor metadata separately.
- Keep `DISPUTE` as a compatibility state until the transition is complete.

## 3. Introduce explicit evidence entity

- Model `Evidence` records for URLs, files and structured attachments.
- Link evidence to disputes and administrative decisions.
- Make evidence auditable and replayable.

## 4. Formal state machine

- Extract a dedicated state-machine policy for escrow, fulfillment and instruction transitions.
- Enforce guard clauses at a single boundary.
- Keep the current logic behind a compatibility adapter during the migration.

## 5. Public event versioning

- Version domain events before exposing them outside Arkhe.
- Keep internal outbox event names stable.
- Add mapping layers for external consumers.

## 6. Safe rename path for `DISPUTE`

Recommended phased migration:

1. Keep `DISPUTE` in storage and contracts for compatibility.
2. Present `DISPUTED` or `Em disputa` in public labels.
3. Add a dual-read mapping in API and playground.
4. Introduce a new enum only after fixtures, tests and migrations are ready.
5. Backfill historical rows if a destructive rename ever becomes necessary.

## 7. Separate fulfillment vocabulary

- Add public-facing fulfillment labels independent from escrow status.
- Show fulfillment progress in the playground and future PWA without implying fund movement.

## 8. Policy engine for release/refund

- Move release/refund eligibility into a dedicated policy module.
- Keep product-specific rules declarative.
- Preserve current execution behavior until the new policy is proven.

## 9. Operational safety notes

- Avoid destructive enum renames while the MVP is validated.
- Add backward-compatible migrations only.
- Keep OpenAPI and Scalar aligned with the compatibility layer.

