# Hosted WebView MVP

## Definition
Hosted WebView Experience is a mobile-first protected payment surface hosted by Arkhe and embedded by a PSP inside its app or portal.

It lets a PSP launch a protected payment flow quickly without a native SDK, while the PSP keeps login, identity, wallet, PIN/OTP, financial authorization and settlement under its own control.

## When to use
- The PSP wants a hosted surface instead of building the whole UX.
- The PSP already owns the customer session.
- The product needs a fast, branded entry point inside the PSP app.
- The team wants Arkhe-managed lifecycle, status and evidence without changing the non-custodial boundary.

## Who uses it
- PSP product and engineering teams.
- Partner support teams that need a lighter integration surface.
- Operations teams that want public state and evidence without exposing internal ledgers.

## Boundary
- PSP owns user login, identity, wallet, balance, authentication and financial execution.
- Arkhe owns escrow orchestration, public state, hosted session control, allowed actions, audit trail and logical ledger.
- Arkhe must not become a PSP, wallet, bank or custodian.

## How the PSP opens it
Recommended MVP flow:
1. PSP backend creates a hosted session.
2. Arkhe returns a hosted URL.
3. PSP app opens the URL in WebView.
4. The user sees only public state and allowed actions.
5. Arkhe updates the escrow lifecycle through the same non-custodial core.
6. PSP returns the user to the app when the flow ends.

Recommended URL shape:
- `GET /experience/sessions/:sessionId`

Recommended session creation shape:
- `POST /hosted-sessions`

## Session model
A hosted session should carry only the minimum data needed to safely open the surface.

```json
{
  "partnerId": "partner_123",
  "escrowId": "esc_123",
  "actorType": "buyer",
  "actorExternalId": "buyer_001",
  "allowedActions": ["view_status", "mark_delivered", "request_refund", "open_dispute"],
  "expiresAt": "2026-06-06T12:30:00Z",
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

## Minimum screens
- Loading and session validation.
- Public payment state.
- Confirm delivery.
- Request refund.
- Open dispute.
- Public proof or simplified history.
- Expired or invalid session.
- Return to PSP app.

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

## Allowed actions
The surface should only show actions that match both actor and state.

Examples:
- `view_status`
- `mark_delivered`
- `request_release`
- `request_refund`
- `open_dispute`
- `view_proof`

## Branding
Support:
- PSP name
- PSP logo
- primary color, if provided safely
- short PSP-branded copy
- Arkhe demo fallback when no branding exists

Do not build an advanced white-label suite in this MVP.

## Security
- Use short-lived session tokens.
- Expire sessions aggressively.
- Keep partner isolation intact.
- Scope every action to actor and state.
- Do not expose API keys or partner secrets in the browser.
- Do not expose raw internal ledger, reconciliation or technical logs.
- Do not let the hosted surface contradict the escrow state machine.

## MVP limitations
- No native SDK.
- No embedded checkout components.
- No payment link / QR product yet.
- No advanced co-branded checkout suite.
- No separate payment domain.
- No change to the non-custodial boundary.

## Difference from other surfaces
| Surface | Purpose | Owner of final UX |
| --- | --- | --- |
| Hosted WebView | Arkhe-hosted surface inside the PSP app | PSP, with Arkhe-managed hosted session |
| PSP Native Experience | PSP-owned native UX | PSP |
| Payment Link / QR | Shareable entry surface | PSP or partner, depending on implementation |

## Status
This is the official MVP surface specification.

The current repo keeps the PWA as the reference/demo surface and separates it from the Hosted WebView product surface.
