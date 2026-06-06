# PSP Native UX Kit

The PSP Native UX Kit is a reference experience package that allows PSPs to implement protected payments natively inside their own app or portal while using Arkhe Core as the non-custodial escrow orchestration engine.

## Para quem
- PSP product, design, engineering and operations teams.
- Arkhe partner teams that need a native embedded experience spec.
- Support and implementation teams validating a pilot.

## Quando usar
- When the PSP wants the final customer UX to live inside its own app or portal.
- When Arkhe must provide the protected payment lifecycle, states, events and evidence trail.
- When Hosted WebView or Payment Link / QR are not the chosen entry surface.

## O que o PSP implementa
- Login, wallet, balance, account selection, PIN/OTP and financial authorization.
- Payment execution and any regulated financial confirmation.
- The final app or portal screens, navigation, support touchpoints and branding.

## O que Arkhe fornece
- Protected payment lifecycle and state model.
- Public status mapping, technical events, audit trail and logical ledger.
- Webhooks, reconciliation support and partner-facing APIs.
- Rules for release, refund and dispute orchestration.

## Fora de escopo
- Native mobile app development by Arkhe.
- WebView implementation.
- Payment Link / QR implementation.
- SDK delivery.
- Arkhe acting as PSP, wallet, bank, custodian or checkout provider.

## Relação com o core
- Arkhe Core remains the orchestration engine.
- The PSP remains the financial executor and owns the customer-facing account context.
- Arkhe tracks lifecycle state, not customer funds.

## Relação com Hosted WebView e Payment Link / QR
- Hosted WebView is a hosted entry surface, not the native PSP experience.
- Payment Link / QR are alternative entry surfaces for the same protected payment model.
- The PSP Native UX Kit is the reference for in-app or in-portal native embedding.

## Jornada principal
1. Entry point no app do PSP.
2. Criar pagamento protegido.
3. Informar contraparte.
4. Informar valor e descrição.
5. Escolher condição de liberação.
6. Rever termos.
7. Confirmar pagamento no PSP.
8. Receber confirmação de pagamento.
9. Acompanhar estado.
10. Confirmar entrega.
11. Solicitar liberação, reembolso ou abrir disputa.
12. Ver comprovativo/histórico.
13. Encerrar fluxo.

## Etapas

| Etapa | Objectivo | Actor principal | Copy pública sugerida | API / evento | Estados de entrada | Estados de saída | Erros comuns |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Entry point | Aceder ao fluxo protegido | Buyer / seller | "Pagamento Protegido" | UI only | any | created | feature hidden, unsupported surface |
| Criar pagamento protegido | Iniciar o fluxo | Buyer | "Envie ou receba com liberação condicionada." | `POST /escrows` | none | created, awaiting_payment | invalid partner, invalid amount |
| Informar contraparte | Identificar a outra parte | Buyer | "Escolha quem vai receber." | `POST /escrows` payload | created | created | missing identifier |
| Informar valor e descrição | Definir o acordo | Buyer / seller | "Indique o valor e o motivo." | `POST /escrows` payload | created | awaiting_payment | currency mismatch, amount invalid |
| Escolher condição de liberação | Fixar a regra | Buyer / seller | "A liberação acontece quando a condição for cumprida." | `POST /escrows` payload | created | awaiting_payment | unsupported condition |
| Rever termos | Validar o resumo | Buyer | "Confirme os detalhes antes de pagar." | UI only | awaiting_payment | awaiting_payment | copy mismatch |
| Confirmar pagamento no PSP | Autorizar financeiramente | Buyer | "O pagamento será processado pelo seu provedor de pagamento." | PSP action + `payment_instruction.dispatch` | awaiting_payment | payment_pending | PIN/OTP failure, saldo insuficiente |
| Receber confirmação de pagamento | Validar execução | Arkhe + PSP | "Pagamento confirmado." | webhook PSP + `payment.deposit.confirmed` | payment_pending | payment_confirmed | timeout, duplicate webhook |
| Acompanhar estado | Mostrar progresso | Buyer / seller | "Acompanhe o estado do fluxo protegido." | `GET /escrows/:id` | payment_confirmed | awaiting_delivery / delivery_confirmed / release_requested / refund_requested / dispute_opened | stale status, sync delay |
| Confirmar entrega | Marcar condição cumprida | Seller / buyer | "Confirme apenas se recebeu o produto ou serviço combinado." | `POST /escrows/:id/mark-delivered` | awaiting_delivery | delivery_confirmed | invalid OTP, already delivered |
| Solicitar liberação, reembolso ou disputar | Pedir próximo passo | Buyer / seller | "Pode abrir uma disputa se houver problema com a entrega." | `POST /escrows/:id/request-release`, `POST /escrows/:id/request-refund`, `POST /escrows/:id/open-dispute` | delivery_confirmed / awaiting_delivery / dispute_opened | release_requested / refund_requested / dispute_opened | invalid state, duplicate request |
| Ver comprovativo/histórico | Consultar evidência | All | "Ver comprovativo" | `GET /escrows/:id/ledger`, `GET /escrows/:id/payment-instructions` | any | any | not found, permission denied |
| Encerrar fluxo | Fechar o caso | All | "Fluxo concluído" | `payment.release.succeeded`, `payment.refund.succeeded`, `escrow.cancelled`, `funding.expired` | release_requested / refund_requested / released / refunded / cancelled / expired | terminal | final callback missing |

## Critérios de aceitação para piloto
- O PSP consegue criar e acompanhar o fluxo dentro do próprio app ou portal.
- O PSP executa a autorização financeira sem Arkhe tocar no pagamento como custodiante.
- O utilizador vê estados públicos consistentes do início ao fim.
- Release, refund e dispute funcionam com webhook e auditoria.
- O suporte consegue inspecionar histórico e estado técnico.
