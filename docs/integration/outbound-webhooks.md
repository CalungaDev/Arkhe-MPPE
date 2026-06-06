# Outbound Webhooks

Arkhe sends outbound webhooks from the outbox worker to a partner configured endpoint.

## Pilot setup
- Endpoint is configured operationally/admin-side on the partner record.
- Stored fields: `partner.webhookUrl` and encrypted `partner.webhookSecret`.
- Public self-service subscription is out of scope for this sprint.

## Dispatch rules
- Timeout: 8 seconds.
- Retry: exponential backoff.
- Delivery attempts: tracked on the outbox event.
- Idempotency: the outbox event id is reused as the idempotency key.
- Dead letters: created after max attempts are exhausted.

## Request headers
- `content-type: application/json`
- `x-outbox-event-id`
- `idempotency-key`
- `x-partner-id`
- `x-event-type`
- `x-arkhe-timestamp`
- `x-arkhe-signature`

## Envelope
```json
{
  "eventId": "evt_123",
  "type": "escrow.status.changed",
  "escrowId": "esc_123",
  "status": "payment_confirmed",
  "timestamp": "2026-01-01T10:00:00.000Z",
  "signature": "v1=...",
  "data": {
    "transactionId": "esc_123",
    "fromStatus": "PENDING_DEPOSIT",
    "toStatus": "PENDING_RELEASE",
    "amountMinor": "50000",
    "currency": "AOA"
  }
}
```

## Signature
- Algorithm: HMAC-SHA256.
- Input: canonical JSON of the unsigned envelope.
- Secret: decrypted partner webhook secret.
- Format: `v1=<hex>`.

## Supported events
| Event | When it fires | Minimum data |
| --- | --- | --- |
| `payment.deposit.requested` | Arkhe creates the initial deposit outbox event | `paymentInstructionId` |
| `payment_instruction.dispatch` | Arkhe dispatches a payment instruction | `paymentInstructionId` |
| `escrow.status.changed` | Arkhe records a partner-visible state transition | `transactionId`, `fromStatus`, `toStatus`, `amountMinor`, `currency` |

## Future events
- `payment.confirmed`
- `payment.failed`
- `delivery.marked`
- `release.requested`
- `release.completed`
- `refund.requested`
- `refund.completed`
- `dispute.opened`
- `escrow.closed`
- `reconciliation.mismatch`

## Verification notes
- Verify the signature before processing the payload.
- Treat duplicate event ids as idempotent.
- Keep an audit trail for each delivery attempt and dead letter.
