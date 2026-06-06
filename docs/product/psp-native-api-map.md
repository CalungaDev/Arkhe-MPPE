# PSP Native API Map

| UX step | Arkhe API | PSP action | Event emitted | Public status |
| --- | --- | --- | --- | --- |
| Create protected payment | `POST /api/v1/escrows` | Send amount, counterparty, terms | `escrow.created` | `created` |
| Review terms | `GET /api/v1/escrows/:id` | Read summary | none | `created` / `awaiting_payment` |
| Read payment instructions | `GET /api/v1/escrows/:id/payment-instructions` | Read all instructions | `payment.deposit.requested` | `payment_pending` |
| Read one payment instruction | `GET /api/v1/escrows/:id/payment-instructions/:instructionId` | Read a specific instruction | `payment.deposit.requested` or `payment_instruction.dispatch` | `payment_pending` |
| Receive PSP webhook | `POST /api/v1/webhooks/providers/:provider` | Send financial confirmation | provider event mapped to escrow event | `payment_pending` / `payment_confirmed` |
| Update fulfillment | `POST /api/v1/escrows/:id/mark-delivered` | Mark delivery complete | `escrow.status.changed` | `delivery_confirmed` |
| Request release | `POST /api/v1/escrows/:id/request-release` | Ask Arkhe to emit release instruction | `payment_instruction.dispatch` | `release_requested` |
| Request refund | `POST /api/v1/escrows/:id/request-refund` | Ask Arkhe to emit refund instruction | `payment_instruction.dispatch` | `refund_requested` |
| Open dispute | `POST /api/v1/escrows/:id/open-dispute` | Open dispute with evidence | `escrow.status.changed` | `dispute_opened` |
| Read ledger | `GET /api/v1/escrows/:id/ledger` | Display evidence timeline | `escrow.status.changed` | any |
| Outbound webhook delivery | internal outbox dispatcher | Consume outbound notifications | `payment.deposit.requested`, `payment_instruction.dispatch`, `escrow.status.changed` | terminal / transitional |
| Reconciliation | `POST /api/v1/admin/reconciliation/run` | Review mismatches | reconciliation events | technical only |

## Confirmed APIs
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

## Future
- Hosted WebView orchestration endpoints.
- Native SDK hooks.
- Public buyer/seller variants.
- Public outbound webhook subscription endpoint.
