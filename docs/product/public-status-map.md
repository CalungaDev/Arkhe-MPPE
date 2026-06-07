# Public Status Map

This document maps internal escrow states to public labels that can be shown in a PSP app, partner platform, co-branded journey or protected payment link.

Public labels must stay simple, action-oriented and consistent with the non-custodial operating model.

The user-facing experience should not expose internal terms such as payment instruction, ledger, reconciliation, provider webhook or PSP adapter.

## Rules

* Do not say that Arkhe holds, keeps, safeguards or moves funds.
* Do not say that Arkhe pays the seller or refunds the buyer.
* Use the PSP, bank or authorized payment partner when describing financial execution.
* Use simple labels that explain the current state and the next possible action.
* Keep technical evidence in secondary detail.
* Treat QR as an optional presentation format for a protected payment link, not as a separate product state.

## Status map

| Internal state       | Public label                                    | Buyer description                                                                                                                        | Seller / merchant description                                                                                                              | Actions available                                                  | Related events                | Models                     |
| -------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ----------------------------- | -------------------------- |
| `created`            | Created / Criado                                | The protected payment was started. / O pagamento protegido foi iniciado.                                                                 | The protected payment flow was opened and is waiting for the next step. / O fluxo foi aberto e aguarda o próximo passo.                    | View details / Ver detalhes                                        | `escrow.created`              | All                        |
| `awaiting_payment`   | Awaiting payment / Aguardando pagamento         | Payment still needs to be completed through the payment partner. / Falta concluir o pagamento através do parceiro de pagamento.          | The flow is open and has not been paid yet. / O fluxo está aberto e ainda não foi pago.                                                    | Pay, cancel if allowed / Pagar, cancelar se permitido              | `payment.deposit.requested`   | All                        |
| `payment_pending`    | Payment processing / Pagamento em processamento | The payment is being confirmed by the payment partner. / O pagamento está a ser confirmado pelo parceiro de pagamento.                   | Confirmation from the payment partner has not arrived yet. / A confirmação do parceiro de pagamento ainda não chegou.                      | Wait / Aguardar                                                    | `payment.deposit.pending`     | All                        |
| `payment_confirmed`  | Payment confirmed / Pagamento confirmado        | The payment was confirmed by the payment partner. / O pagamento foi confirmado pelo parceiro de pagamento.                               | The payment has been validated by the payment partner. / O pagamento foi validado pelo parceiro de pagamento.                              | Wait for delivery / Aguardar entrega                               | `payment.deposit.confirmed`   | All                        |
| `awaiting_delivery`  | Awaiting delivery / Aguardando entrega          | The delivery or agreed condition still needs to be completed. / Falta cumprir a entrega ou condição acordada.                            | The next step depends on the commercial delivery or agreed condition. / O próximo passo depende da entrega comercial ou condição acordada. | Confirm delivery, open dispute / Confirmar entrega, abrir disputa  | `fulfillment.dispatched`      | All                        |
| `delivery_confirmed` | Delivery confirmed / Entrega confirmada         | The agreed condition was confirmed. / A condição acordada foi confirmada.                                                                | Delivery was accepted or validated. / A entrega foi aceite ou validada.                                                                    | Request release, open dispute / Solicitar liberação, abrir disputa | `fulfillment.delivered`       | All                        |
| `release_requested`  | Release requested / Liberação solicitada        | The release request is being processed by the payment partner. / O pedido de liberação está a ser processado pelo parceiro de pagamento. | The release request was sent for financial execution. / O pedido de liberação foi enviado para execução financeira.                        | Wait / Aguardar                                                    | `release.instruction_created` | All                        |
| `released`           | Payment released / Pagamento liberado           | The payment partner confirmed the release. / O parceiro de pagamento confirmou a liberação.                                              | The release was confirmed by the payment partner. / A liberação foi confirmada pelo parceiro de pagamento.                                 | View proof / Ver comprovativo                                      | `payment.release.succeeded`   | All                        |
| `refund_requested`   | Refund requested / Reembolso solicitado         | The refund request is being processed by the payment partner. / O pedido de reembolso está a ser processado pelo parceiro de pagamento.  | The refund request was sent for financial execution. / O pedido de reembolso foi enviado para execução financeira.                         | Wait / Aguardar                                                    | `refund.instruction_created`  | All                        |
| `refunded`           | Refunded / Reembolsado                          | The payment partner confirmed the refund. / O parceiro de pagamento confirmou o reembolso.                                               | The refund was confirmed by the payment partner. / O reembolso foi confirmado pelo parceiro de pagamento.                                  | View proof / Ver comprovativo                                      | `payment.refund.succeeded`    | All                        |
| `dispute_opened`     | In dispute / Em disputa                         | The protected payment is under review. / O pagamento protegido está em análise.                                                          | The operation requires review before release or refund. / A operação exige análise antes de liberação ou reembolso.                        | View details, submit evidence / Ver detalhes, enviar evidência     | `dispute.opened`              | All                        |
| `cancelled`          | Cancelled / Cancelado                           | The protected payment was closed before completion. / O pagamento protegido foi encerrado antes de concluir.                             | The flow will not continue. / O fluxo não vai prosseguir.                                                                                  | View reason / Ver motivo                                           | `escrow.cancelled`            | All                        |
| `expired`            | Expired / Expirado                              | The time to complete the next step has ended. / O tempo para concluir o próximo passo terminou.                                          | The payment window expired. / A janela de pagamento expirou.                                                                               | Restart flow if allowed / Reiniciar fluxo se permitido             | `funding.expired`             | Co-branded, Protected Link |
| `failed`             | Failed / Falhou                                 | The payment or next step could not be completed. / O pagamento ou próximo passo não pôde ser concluído.                                  | The operation needs a new attempt or support review. / A operação precisa de nova tentativa ou análise de suporte.                         | Try again, contact support / Tentar novamente, contactar suporte   | `payment.failed`              | All                        |

## Model labels

Use these model labels consistently:

| Internal/product term     | Public or partner-facing term        |
| ------------------------- | ------------------------------------ |
| PSP Native Experience     | PSP Native App                       |
| Hosted WebView Experience | Co-branded Experience                |
| Payment Link / QR         | Protected Payment Link               |
| QR                        | QR code for a protected payment link |
| Surface                   | Implementation model                 |

## Notes for PSP native integration

In a PSP native app, the PSP may choose to translate these labels into its own product language. Arkhe should provide the state and recommended label, but the PSP can adapt copy to match its product standards.

The boundary must remain clear: the PSP or authorized payment partner confirms payment, release and refund execution.

## Notes for co-branded experience

In a co-branded experience, Arkhe-supported copy can be used more directly. The partner brand may appear in the flow, but the financial executor should be visible where payment execution is described.

## Notes for protected payment links

In protected payment links, expiry and trust language are especially important. The link should show:

* transaction amount;
* seller or merchant identity, where applicable;
* payment partner identity, where applicable;
* current status;
* expiration state;
* proof or receipt after completion.

A QR code, when used, should resolve to the protected payment link. It does not need a separate lifecycle model.
