# PSP Native Implementation Blueprint

## Visão geral
This blueprint explains how a PSP embeds protected payments natively inside its own app or portal while Arkhe Core manages the protected payment lifecycle.

## Pré-requisitos
- Partner configured in Arkhe.
- API key and scopes enabled.
- Webhook endpoint ready and verified.
- Idempotency strategy in place.
- PSP execution flow available for deposit, release and refund.

## Autenticação
- Use partner authentication with `x-partner-id` and `x-api-key`.
- If HMAC is enabled, send `x-timestamp`, `x-nonce` and `x-signature`.
- Treat every write as idempotent.

## Criar fluxo protegido
- Call `POST /api/v1/escrows`.
- Include amount, currency, counterparty, description, expiry and release condition.
- Persist your own UI reference if needed.

## Executar pagamento pelo PSP
- Render the PSP auth surface in your own app.
- Collect PIN, OTP, balance or wallet confirmation.
- Send the financial execution through your PSP payment flow.
- Send the corresponding provider webhook back to Arkhe.

## Enviar e receber eventos
- Consume outbound Arkhe webhooks in your partner system.
- Send provider callbacks to `POST /api/v1/webhooks/providers/:provider`.
- Keep event handling idempotent and ordered.

## Consultar estado
- Read `GET /api/v1/escrows/:id`.
- Read `GET /api/v1/escrows/:id/payment-instructions`.
- Read `GET /api/v1/escrows/:id/ledger`.

## Exibir estados públicos
- Map internal state to the public labels defined in the status map.
- Keep buyer and seller labels simple and action-oriented.
- Do not expose Arkhe as PSP, wallet, bank or custodian.

## Implementar acções do utilizador
- Use `POST /api/v1/escrows/:id/mark-delivered`.
- Use `POST /api/v1/escrows/:id/request-release`.
- Use `POST /api/v1/escrows/:id/request-refund`.
- Use `POST /api/v1/escrows/:id/open-dispute`.

## Tratar erros
- Show payment failure, expiry, duplicate action and invalid state clearly.
- Provide a retry or support path where allowed.
- Preserve the technical error id for support.

## Webhooks
- Verify signature and source before processing.
- Deduplicate by event id or provider reference.
- Store timestamps, payload hash and partner context.

## Reconciliar
- Compare your PSP execution evidence with Arkhe instruction history.
- Investigate pending, failed and unknown instructions.
- Use reconciliation reports before go-live and daily after launch.

## Checklist de go-live
- Pilot flow works end to end in PSP app or portal.
- Webhooks are verified and idempotent.
- Release, refund and dispute are tested.
- Audit trail is visible to support.
- Reconciliation is stable.
- Customer copy is approved.
- Responsibility split is accepted.
