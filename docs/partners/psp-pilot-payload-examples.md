# PSP Pilot Payload Examples

## Payment instruction list item
```json
{
  "id": "pi_123",
  "transactionId": "esc_123",
  "type": "DEPOSIT",
  "status": "PENDING",
  "amountMinor": "50000",
  "currency": "AOA",
  "providerCode": "sandbox",
  "providerReference": "psp_ref_123",
  "idempotencyKey": "pi-idem-1",
  "createdAt": "2026-01-01T10:00:00.000Z",
  "updatedAt": "2026-01-01T10:05:00.000Z",
  "failureCode": null,
  "failureMessage": null
}
```

## Single payment instruction response
Same shape as the list item, returned by `GET /api/v1/escrows/:id/payment-instructions/:instructionId`.

## Outbound webhook envelope
See [docs/examples/psp-pilot/09-outbound-webhook-example.json](../examples/psp-pilot/09-outbound-webhook-example.json).
