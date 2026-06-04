# PSP Adapter Contract

## Goal

Any future PSP integration must only implement the adapter contract below. The escrow core must not depend on provider-specific HTTP details, event formats, retry semantics or status enums outside this boundary.

## Required methods

- `createPaymentInstruction(input)`
- `releasePayment(input)`
- `refundPayment(input)`
- `verifyWebhookSignature(input)`
- `parseWebhookEvent(input)`
- `fetchPaymentStatus(input)`
- `mapProviderStatusToInternalStatus(providerStatus)`

The escrow core must only depend on these methods.

## Input rules

- All monetary values use minor units with `bigint`.
- All partner and transaction identifiers use UUID.
- Implementations must be idempotent for repeated instruction requests.
- Webhook verification must fail closed.
- Unknown PSP status must map to internal `UNKNOWN`.

## Expected behaviors

- `createPaymentInstruction()`: create deposit intent or equivalent PSP instruction.
- `releasePayment()`: request fund release.
- `refundPayment()`: request refund.
- `verifyWebhookSignature()`: validate provider signature using the provider secret and raw payload.
- `parseWebhookEvent()`: normalize raw provider payload into a provider-neutral event.
- `fetchPaymentStatus()`: query the provider for the latest authoritative status.
- `mapProviderStatusToInternalStatus()`: convert provider state into Arkhe internal status.

## Contract test matrix

Each adapter must pass the following scenarios:

- deposit created
- deposit confirmed
- deposit expired
- release requested
- release confirmed
- refund requested
- refund confirmed
- webhook duplicated
- webhook out of order
- webhook with invalid signature
- timeout from PSP
- ambiguous PSP response
- PSP 5xx
- PSP rate limit
- UNKNOWN status
- reconciliation resolves UNKNOWN

## Notes

- Legacy adapter aliases may exist inside adapters for transitional compatibility, but the core must not depend on them.
- Sandbox and simulator adapters are allowed to emulate PSP behavior, but their behavior must stay deterministic and well documented.
