# PSP Pilot Webhooks and Events

## Inbound PSP -> Arkhe
- PSP sends provider webhooks to `POST /api/v1/webhooks/providers/:provider`.
- Arkhe validates HMAC, deduplicates the provider event id, and updates escrow state.
- Invalid signatures are rejected with `401`.

## Outbound Arkhe -> PSP / partner
- Arkhe uses the outbox worker to deliver outbound webhooks.
- Delivery endpoints are configured operationally/admin-side through the partner model.
- Public self-service subscription is out of scope for this sprint.
- Full contract: [docs/integration/outbound-webhooks.md](../integration/outbound-webhooks.md)

## Supported outbound event types
- `payment.deposit.requested`
- `payment_instruction.dispatch`
- `escrow.status.changed`

## Operational notes
- Delivery uses `x-outbox-event-id` and `idempotency-key` set to the outbox event id.
- Retry is handled by the worker with exponential backoff.
- Dead letters are available in admin ops.
- The webhook secret is stored encrypted and decrypted only during dispatch.
