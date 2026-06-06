# Pilot Error Catalog

## Format
Each error below is a pilot-level handling guide, not a formal final catalog.

## Authentication error
- HTTP: `401`
- Logical code: `UNAUTHORIZED`
- Safe UI: `Authentication failed.`
- Action: fix credentials or signature.
- Retry: no

## Partner invalid
- HTTP: `404` or `401`
- Logical code: `PARTNER_NOT_FOUND` / `WEBHOOK_PARTNER_INVALIDO`
- Safe UI: `Partner not available.`
- Action: verify partner id and activation.
- Retry: no

## Scope insufficient
- HTTP: `403`
- Logical code: `FORBIDDEN`
- Safe UI: `You do not have permission to perform this action.`
- Action: use a key with the correct scopes.
- Retry: no

## Escrow not found
- HTTP: `404`
- Logical code: `ESCROW_NOT_FOUND`
- Safe UI: `Escrow not found.`
- Action: verify the escrow id.
- Retry: no

## Invalid state for action
- HTTP: `409`
- Logical code: `ESCROW_INVALID_STATE_TRANSITION` or `ESCROW_FINAL_STATE`
- Safe UI: `This action is not allowed in the current state.`
- Action: refresh state before retrying.
- Retry: no

## Idempotency conflict
- HTTP: `409`
- Logical code: `IDEMPOTENCY_CONFLICT`
- Safe UI: `The request was already processed with different data.`
- Action: reuse the same payload or inspect the original request.
- Retry: no

## Payment instruction unavailable
- HTTP: `404` or `409`
- Logical code: `PAYMENT_INSTRUCTION_NOT_FOUND`
- Safe UI: `Payment instruction is not available yet.`
- Action: query escrow state and wait for instruction creation.
- Retry: maybe

## PSP event invalid
- HTTP: `400`
- Logical code: `WEBHOOK_CONTRACT_INVALID`
- Safe UI: `Event payload is invalid.`
- Action: correct the webhook payload.
- Retry: no

## Signature invalid
- HTTP: `401`
- Logical code: `UNAUTHORIZED`
- Safe UI: `Security validation failed.`
- Action: fix timestamp, nonce or signature.
- Retry: yes after fix

## Duplicate webhook
- HTTP: `201` or ignored
- Logical code: `INBOX_DUPLICATE`
- Safe UI: `Event already processed.`
- Action: no-op.
- Retry: no

## Reconciliation mismatch
- HTTP: `200`
- Logical code: `RECONCILIATION_MISMATCH`
- Safe UI: `Manual review required.`
- Action: investigate evidence and ledger.
- Retry: no

## Internal error
- HTTP: `500`
- Logical code: `INTERNAL_ERROR`
- Safe UI: `Something went wrong.`
- Action: inspect logs and retry once if safe.
- Retry: maybe

## Timeout
- HTTP: `408` or client timeout
- Logical code: `TIMEOUT`
- Safe UI: `Request timed out.`
- Action: check status before retrying.
- Retry: yes, with idempotency

