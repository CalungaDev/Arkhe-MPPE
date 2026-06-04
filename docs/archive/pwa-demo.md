# Arkhe Buyer-facing Demo

## 1. Objective

The Arkhe Buyer-facing Demo is a mobile-first PWA that shows a simple co-branded escrow journey from creation to completion.

It is designed for PSPs, banks and partners who want to explain the user-facing experience without exposing technical console detail by default.

## 2. PWA vs Validation Console

The Validation Console is the operational and technical surface.

It is used for:

- raw payloads and responses;
- ledger and audit inspection;
- sandbox executor actions;
- reconciliation and operational debugging;
- API-level validation.

The Buyer-facing Demo is the buyer-facing and co-branded surface.

It is used for:

- a guided transaction journey;
- simple release, refund and dispute demos;
- a clean receipt at the end;
- a lightweight experience that feels closer to checkout or a WebView.

## 3. Supported flows

- Release
- Refund
- Dispute with release or refund resolution

## 4. How to run locally

1. Start the API.
2. Open `pwa/index.html` directly from the workspace or use `http://localhost:3000/pwa/` when the server is running.
3. Optionally pass query parameters for backend mode:
   - `baseUrl`
   - `partnerId`
   - `apiKey`
   - `adminToken`

Example:

`http://localhost:3000/pwa/?baseUrl=http://localhost:3000/api/v1&partnerId=...&apiKey=...&adminToken=...`

If no backend credentials are present, the PWA runs in demo-only mode.

The `Open API Docs` link only resolves to the live server when the backend is running. When opening the HTML file directly, the guided flow still works, but API docs are not available from that static entrypoint.

## 5. What is real backend

When credentials are configured, the PWA can use the same escrow and sandbox endpoints as the Validation Console:

- `POST /api/v1/escrows`
- `POST /api/v1/escrows/:id/mark-delivered`
- `POST /api/v1/escrows/:id/request-release`
- `POST /api/v1/escrows/:id/request-refund`
- `POST /api/v1/escrows/:id/open-dispute`
- `POST /api/v1/admin/escrows/:id/resolve-dispute`
- `POST /api/v1/admin/sandbox/psp/instructions/:paymentInstructionId/succeed`

## 6. What is sandbox

Sandbox is the simulated financial executor path.

It confirms funding, payout and refund without moving real money.

## 7. What is demo-only

Demo-only state is local browser state used when backend credentials are not available.

It keeps the guided demo available without requiring a full integration setup.

Demo-only state is clearly labeled in the code and in the UI.

## 8. How to use in a PSP meeting

1. Start the release flow and walk through funding, delivery and payout.
2. Start the refund flow and show how the buyer can be refunded.
3. Start the dispute flow and show how a resolver chooses release or refund.
4. Switch themes to match the partner presentation.
5. Open the Validation Console when technical detail is needed.

## 9. Limitations

- It is not a production checkout.
- It does not custody funds.
- It does not replace the Validation Console.
- It does not expose technical payloads by default.
- It does not model KYC, wallet balances or native mobile behavior.
- It is a demo surface for guided product conversations.
