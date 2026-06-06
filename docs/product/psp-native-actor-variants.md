# PSP Native Actor Variants

## Buyer
- Objectivo: criar, acompanhar e encerrar um pagamento protegido.
- Telas relevantes: entry card, create, review, PSP auth, status, confirm delivery, refund, dispute, history.
- Acções permitidas: criar fluxo, pagar, acompanhar, confirmar entrega, solicitar reembolso, abrir disputa.
- Estados visíveis: created, awaiting_payment, payment_pending, payment_confirmed, awaiting_delivery, delivery_confirmed, release_requested, refund_requested, dispute_opened, released, refunded, cancelled, expired, failed.
- Riscos de UX: confundir pagamento confirmado com pagamento liberado; chamar suporte ao PSP errado; não entender a diferença entre disputa e reembolso.

## Seller / merchant
- Objectivo: receber notificação, acompanhar e responder ao fluxo.
- Telas relevantes: status, detail, delivery evidence, release request, dispute response, history.
- Acções permitidas: acompanhar pagamento, confirmar entrega quando aplicável, solicitar liberação, responder disputa, rever histórico.
- Estados visíveis: created, payment_confirmed, awaiting_delivery, delivery_confirmed, release_requested, dispute_opened, released, refunded, cancelled, expired.
- Riscos de UX: assumir que Arkhe executa o pagamento; tratar entrega como ação financeira; esconder a disputa.

## PSP operator / support
- Objectivo: consultar o fluxo e apoiar resolução operacional.
- Telas relevantes: detail, timeline, instructions, ledger, reconciliation, webhook logs, dispute tools.
- Acções permitidas: consultar estado técnico, analisar eventos, validar reconciliação, acionar suporte interno, rever evidências.
- Estados visíveis: all public states + internal technical transitions.
- Riscos de UX: expor informação técnica demais ao cliente final; confundir apoio operacional com decisão financeira.
