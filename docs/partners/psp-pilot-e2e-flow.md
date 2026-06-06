# PSP Pilot E2E Flow

## Happy path
1. PSP creates escrow via `POST /api/v1/escrows`.
2. Arkhe creates the escrow and its payment instructions.
3. PSP fetches `GET /api/v1/escrows/:id/payment-instructions`.
4. PSP can fetch a single instruction with `GET /api/v1/escrows/:id/payment-instructions/:instructionId`.
5. PSP executes payment on its own rails.
6. PSP posts a provider webhook to `POST /api/v1/webhooks/providers/:provider`.
7. Arkhe validates signature and normalizes the event.
8. Arkhe updates escrow and payment instruction state.
9. PSP polls `GET /api/v1/escrows/:id`.
10. Buyer marks delivery via `POST /api/v1/escrows/:id/mark-delivered`.
11. Seller or PSP requests release via `POST /api/v1/escrows/:id/request-release`.
12. PSP executes release and confirms it by webhook.
13. Arkhe updates ledger and audit.
14. Arkhe emits outbound webhooks to the partner when configured.
15. PSP runs reconciliation via `POST /api/v1/admin/reconciliation/run`.
16. Flow closes.

## Known limits
- No WebView.
- No payment link / QR.
- No native SDK.
- No public buyer/seller endpoints.
- No public self-service outbound webhook subscription.
