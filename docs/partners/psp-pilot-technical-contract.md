# PSP Pilot Technical Contract

## Scope
- PSP-first, non-custodial pilot.
- No WebView.
- No payment link / QR.
- No native SDK.
- No public buyer/seller actor variants.
- No public self-service outbound webhook subscription.

## Auth
- `x-partner-id`
- `x-api-key`
- `Idempotency-Key` on write operations
- `x-request-id` recommended
- request signing headers when enabled by the key: `x-timestamp`, `x-nonce`, `x-signature`

## Confirmed endpoints
- `POST /api/v1/escrows`
- `GET /api/v1/escrows/:id`
- `GET /api/v1/escrows/:id/payment-instructions`
- `GET /api/v1/escrows/:id/payment-instructions/:instructionId`
- `GET /api/v1/escrows/:id/ledger`
- `POST /api/v1/escrows/:id/request-release`
- `POST /api/v1/escrows/:id/request-refund`
- `POST /api/v1/escrows/:id/mark-delivered`
- `POST /api/v1/escrows/:id/open-dispute`
- `POST /api/v1/webhooks/providers/:provider`
- `POST /api/v1/admin/reconciliation/run`

## PaymentInstruction single lookup
- The new endpoint is partner-scoped and escrow-scoped.
- It returns `404` when the escrow or instruction is not accessible to the authenticated partner.
- It uses the same DTO family as the list endpoint.

## Outbound webhooks
- Arkhe dispatches outbound webhooks through the outbox worker.
- Endpoint configuration is operational/admin-side using the partner model.
- Public self-service subscription is out of scope for this sprint.
- Full contract: [docs/integration/outbound-webhooks.md](../integration/outbound-webhooks.md)

## Pilot flow
1. PSP creates an escrow.
2. Arkhe returns `PENDING_DEPOSIT`.
3. PSP reads payment instructions.
4. PSP may query a single instruction by id.
5. PSP executes payment on its own rails.
6. PSP sends a signed provider webhook to Arkhe.
7. Arkhe validates signature, deduplicates by provider event id, and updates state.
8. PSP polls escrow and ledger as needed.
9. Buyer confirms delivery.
10. Seller or PSP requests release.
11. PSP executes release and confirms it by webhook.
12. Arkhe finalizes ledger and audit.
13. Reconciliation runs.

## Limits
- No hosted WebView.
- No payment link / QR.
- No native SDK.
- No public outbound webhook subscription endpoint.
- No change to the non-custodial boundary.

## Examples
- [03b Get Payment Instruction](../examples/psp-pilot/03b-get-payment-instruction.http)
- [Outbound webhook payload](../examples/psp-pilot/09-outbound-webhook-example.json)
- [Verify webhook signature](../examples/psp-pilot/10-verify-outbound-webhook-signature.md)
