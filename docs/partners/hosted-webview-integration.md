# Hosted WebView Integration

## Overview
Hosted WebView is an Arkhe-hosted protected payment surface that the PSP opens inside its own app.

It is designed for fast rollout, mobile-first UX, and a strict PSP/Arkhe boundary.

## When to use
- The PSP wants a hosted surface without a native SDK.
- The PSP already controls login, identity and payment execution.
- The team wants public state and allowed actions with minimal integration effort.

## Prerequisites
- A PSP partner account.
- An escrow already created or a controlled flow ready to create one.
- A session TTL policy.
- A return URL from the PSP app.
- Branding inputs, if the PSP wants branded presentation.

## Flow
1. PSP backend creates a hosted session in Arkhe.
2. Arkhe returns a hosted URL.
3. PSP app opens the URL in a WebView.
4. Arkhe validates session, actor and expiry.
5. The user sees public state and allowed actions.
6. Arkhe updates the escrow lifecycle when a permitted action is submitted.
7. PSP receives webhooks or polls the core API as needed.
8. The WebView returns the user to the PSP app.

## Proposed session endpoint
### `POST /hosted-sessions`
Request:
```http
POST /hosted-sessions
Content-Type: application/json
x-partner-id: {{partnerId}}
x-api-key: {{apiKey}}
Idempotency-Key: {{idempotencyKey}}
```

```json
{
  "escrowId": "esc_123",
  "actorType": "buyer",
  "actorExternalId": "buyer_001",
  "allowedActions": ["view_status", "mark_delivered", "request_refund", "open_dispute"],
  "returnUrl": "pspapp://protected-payment/complete",
  "locale": "pt-AO",
  "mode": "webview",
  "branding": {
    "name": "PSP Exemplo",
    "logoUrl": "https://example.com/logo.png",
    "primaryColor": "#111111"
  }
}
```

Response:
```json
{
  "sessionId": "hs_123",
  "sessionUrl": "https://arkhe.example/experience/sessions/hs_123?token=...",
  "expiresAt": "2026-06-06T12:30:00Z"
}
```

## Open URL
### `GET /experience/sessions/:sessionId`
The hosted route must:
- validate the session or token;
- load public escrow context;
- show only safe public data;
- apply basic branding;
- display the public status;
- show only allowed actions;
- fail safely when expired, invalid or unauthorized.

## Public states
Use the public map only:
- Criado
- Aguardando pagamento
- Pagamento em processamento
- Pagamento confirmado
- Aguardando entrega
- Entrega confirmada
- Liberação solicitada
- Pagamento liberado
- Reembolso solicitado
- Reembolsado
- Em disputa
- Cancelado
- Expirado
- Falhou

## Supported actions
- `POST /escrows/:id/mark-delivered`
- `POST /escrows/:id/request-refund`
- `POST /escrows/:id/open-dispute`
- `POST /escrows/:id/request-release`

Use these only through a secure backend-for-frontend or a restricted session token. Never expose partner credentials in the browser.

## Return to PSP
The hosted session should return the user to `returnUrl` when the flow ends or the user leaves the hosted surface.

## Security
- Short-lived tokens only.
- Partner isolation.
- Actor scoping.
- State-based action gating.
- Idempotency on write actions.
- No sensitive logs in the public surface.

## Errors
- Invalid session
- Expired session
- Unauthorized actor
- Action not allowed
- Session not found

## Examples
- [01-create-hosted-session](../examples/hosted-webview/01-create-hosted-session.http)
- [02-open-webview-url](../examples/hosted-webview/02-open-webview-url.md)
- [03-get-session-public-context](../examples/hosted-webview/03-get-session-public-context.http)
- [04-mark-delivered-from-webview](../examples/hosted-webview/04-mark-delivered-from-webview.http)
- [05-request-refund-from-webview](../examples/hosted-webview/05-request-refund-from-webview.http)
- [06-open-dispute-from-webview](../examples/hosted-webview/06-open-dispute-from-webview.http)
