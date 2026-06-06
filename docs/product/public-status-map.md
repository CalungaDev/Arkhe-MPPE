# Public Status Map

| Internal state | Public label | Buyer description | Seller / merchant description | Actions available | Related events | Surfaces |
| --- | --- | --- | --- | --- | --- | --- |
| `created` | Criado | O pagamento protegido foi iniciado. | O fluxo foi aberto e aguarda o próximo passo. | Ver detalhes | `escrow.created` | All |
| `awaiting_payment` | Aguardando pagamento | Falta concluir o pagamento. | O fluxo está aberto e ainda não foi pago. | Pagar, cancelar if allowed | `payment.deposit.requested` | All |
| `payment_pending` | Pagamento em processamento | O pagamento está a ser confirmado. | A confirmação ainda não chegou. | Aguardar | `payment.deposit.pending` | All |
| `payment_confirmed` | Pagamento confirmado | O valor foi confirmado pelo PSP. | O pagamento já está validado. | Aguardar entrega | `payment.deposit.confirmed` | All |
| `awaiting_delivery` | Aguardando entrega | Falta cumprir a entrega ou condição acordada. | O próximo passo depende da execução comercial. | Confirmar entrega, abrir disputa | `fulfillment.dispatched` | All |
| `delivery_confirmed` | Entrega confirmada | A condição foi cumprida. | A entrega foi aceite ou validada. | Pedir liberação, abrir disputa | `fulfillment.delivered` | All |
| `release_requested` | Liberação solicitada | A liberação foi pedida e está em processamento. | O sistema já pediu a liberação. | Aguardar | `release.instruction_created` | All |
| `released` | Pagamento liberado | O pagamento foi concluído para o beneficiário. | A liberação foi confirmada. | Ver comprovativo | `payment.release.succeeded` | All |
| `refund_requested` | Reembolso solicitado | O reembolso foi pedido e está em processamento. | O sistema já pediu o reembolso. | Aguardar | `refund.instruction_created` | All |
| `refunded` | Reembolsado | O valor foi devolvido. | O reembolso foi confirmado. | Ver comprovativo | `payment.refund.succeeded` | All |
| `dispute_opened` | Em disputa | O fluxo foi suspenso para análise. | A operação exige revisão. | Ver detalhes, enviar evidência | `dispute.opened` | All |
| `cancelled` | Cancelado | O fluxo foi encerrado sem avançar. | O fluxo não vai prosseguir. | Ver motivo | `escrow.cancelled` | All |
| `expired` | Expirado | O tempo para concluir terminou. | A janela de pagamento expirou. | Reiniciar fluxo | `funding.expired` | Link/QR, Hosted |
| `failed` | Falhou | O pagamento ou a instrução falhou. | A operação precisa de novo passo ou suporte. | Tentar novamente, contactar suporte | `payment.failed` | All |

Public labels must stay simple and action-oriented.
