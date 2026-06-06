# Verify Outbound Webhook Signature

```ts
import { verifyArkheWebhookSignature } from '../../../sdk';

const ok = verifyArkheWebhookSignature({
  secret: process.env.ARKHE_WEBHOOK_SECRET ?? '',
  event: {
    eventId: 'evt_123',
    type: 'escrow.status.changed',
    escrowId: 'esc_123',
    status: 'payment_confirmed',
    timestamp: '2026-01-01T10:00:00.000Z',
    signature: 'v1=abcdef123456',
  },
  signatureHeader: 'v1=abcdef123456',
});
```

- Compare the header value with the computed signature.
- Reject the event if the signature is invalid or missing.
- Use the outbox event id as the idempotency key on the receiver side.
