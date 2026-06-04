# Arkhe Escrow Validation Console Flow Map

## Objective

The Validation Console is the browser-based demo used to validate Arkhe Core as a non-custodial escrow orchestration engine. It shows when Arkhe changes state, when a PaymentInstruction is emitted, and when the authorized financial executor confirms funding, payout or refund.

## Console modes

- Guided Mode: step-by-step validation for product, operations, risk and business reviews.
- Advanced/API Mode: request payloads, responses, headers, idempotency keys, provider event IDs and operational diagnostics.

## Supported flows

| Flow | Console action | API path |
| --- | --- | --- |
| Create demo partner | `Create demo partner` | `POST /api/v1/admin/partners` |
| Create escrow | `Create escrow` | `POST /api/v1/escrows` |
| Confirm funding | `Confirm funding` | `POST /api/v1/admin/sandbox/psp/instructions/:id/succeed` |
| Mark dispatched | `Mark dispatched` | `POST /api/v1/escrows/:id/mark-dispatched` |
| Mark delivered | `Mark delivered` | `POST /api/v1/escrows/:id/mark-delivered` |
| Emit release instruction | `Emit release instruction` | `POST /api/v1/escrows/:id/request-release` |
| Confirm payout | `Confirm payout` | `POST /api/v1/admin/sandbox/psp/instructions/:id/succeed` |
| Emit refund instruction | `Emit refund instruction` | `POST /api/v1/escrows/:id/request-refund` |
| Confirm refund | `Confirm refund` | `POST /api/v1/admin/sandbox/psp/instructions/:id/succeed` |
| Open dispute | `Open dispute` | `POST /api/v1/escrows/:id/open-dispute` |
| Resolve dispute | `Resolve dispute` | `POST /api/v1/admin/escrows/:id/resolve-dispute` |
| Reset delivery OTP lock | `Reset delivery OTP lock` | `POST /api/v1/admin/escrows/:id/reset-delivery-otp-lock` |
| Ops dashboard | `Refresh ops` | `GET /api/v1/admin/ops/*` |
| Dead letters | `Outbox`, `Inbox` | `GET /api/v1/admin/outbox/dead-letter`, `GET /api/v1/admin/inbox/dead-letter` |
| Reconciliation | `Reconciliation` | `GET /api/v1/admin/reconciliation/*` |
| Demo webhooks | `Demo webhooks` | `GET /api/v1/demo/webhooks/arkhe` |

## Demo requirements

- `NODE_ENV=development`
- `ENABLE_API_DOCS=true`
- `SANDBOX_TOOLS_ENABLED=true`
- `CORS_ORIGIN=*` when opening the HTML from another host
- `ADMIN_AUTH_USERNAME` and `ADMIN_AUTH_PASSWORD_HASH` configured if you want to use a real admin session instead of the bootstrap demo

## Recommended demo path

### Protected payment with release

1. Create demo partner
2. Create escrow
3. Confirm funding
4. Mark dispatched
5. Mark delivered
6. Emit release instruction
7. Confirm payout
8. Review receipt, ledger and event timeline

### Refund

1. Create demo partner
2. Create escrow
3. Confirm funding
4. Emit refund instruction
5. Confirm refund
6. Review receipt, ledger and event timeline

### Dispute

1. Create demo partner
2. Create escrow
3. Confirm funding
4. Open dispute
5. Resolve dispute to release or refund
6. Confirm payout or refund
7. Review receipt, ledger and event timeline

## Notes

- The timeline in the console is a demo timeline derived from the actions performed in the browser.
- The receipt is built from the final escrow, instruction and ledger state available in the console.
- Payment instructions are technical instructions. They do not move money by themselves.

## Validation Demo Readiness

- [ ] Build passing
- [ ] Backend tests passing
- [ ] Validation Console available
- [ ] Guided release flow tested
- [ ] Guided refund flow tested
- [ ] Guided dispute flow tested
- [ ] Partner Guide available
- [ ] Scalar/OpenAPI available
- [ ] Swagger available
- [ ] No real money movement notice visible
- [ ] Arkhe vs Financial Executor responsibility visible
- [ ] Final receipt generated
- [ ] Event timeline visible
- [ ] Advanced/API mode available
