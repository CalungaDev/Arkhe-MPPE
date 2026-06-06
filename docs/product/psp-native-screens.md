# PSP Native Screens

## A. Entry card / botão
- Objectivo: entrar no fluxo protegido.
- Conteúdo mínimo: título, subtítulo, CTA.
- Acções: abrir criação do pagamento.
- Estados suportados: idle, unavailable, hidden.
- API/evento: none.
- Copy sugerida: "Pagamento Protegido" / "Envie ou receba com liberação condicionada."
- Responsabilidade: PSP controla presença, Arkhe fornece a lógica.

## B. Criar pagamento protegido
- Objectivo: recolher os dados base.
- Conteúdo mínimo: valor, moeda, contraparte, descrição, prazo, condição de liberação, referência externa opcional.
- Acções: continuar, guardar rascunho, cancelar.
- Estados suportados: draft, validation error.
- API/evento: `POST /escrows`.
- Copy sugerida: "Indique o valor e o motivo."
- Responsabilidade: PSP controla validação visual; Arkhe valida regras do fluxo.

## C. Rever e confirmar
- Objectivo: validar o acordo antes da autorização financeira.
- Conteúdo mínimo: valor, contraparte, condição, taxas se existirem, aviso sobre o executor financeiro, aviso de que Arkhe gere o ciclo protegido quando aplicável ao branding.
- Acções: voltar, confirmar.
- Estados suportados: ready, blocked, review mismatch.
- API/evento: `GET /escrows/:id`.
- Copy sugerida: "Confirme os detalhes antes de pagar."
- Responsabilidade: PSP apresenta e executa a confirmação final.

## D. Autorização financeira PSP
- Objectivo: finalizar a parte financeira.
- Conteúdo mínimo: PIN, OTP, saldo, conta, wallet, confirmação.
- Acções: autorizar, cancelar.
- Estados suportados: pending auth, denied, timeout.
- API/evento: PSP only.
- Copy sugerida: "O pagamento será processado pelo seu provedor de pagamento."
- Responsabilidade: PSP only.

## E. Estado do fluxo protegido
- Objectivo: mostrar progresso.
- Conteúdo mínimo: label público, descrição, próximas acções, timeline simples.
- Acções: atualizar, ver detalhe, pedir ajuda.
- Estados suportados: all public states.
- API/evento: `GET /escrows/:id`.
- Copy sugerida: "Acompanhe o estado do fluxo protegido."
- Responsabilidade: Arkhe fornece o estado; PSP renderiza.

## F. Confirmar entrega
- Objectivo: marcar a condição cumprida.
- Conteúdo mínimo: resumo do acordo, prova opcional, CTA de confirmação.
- Acções: confirmar, cancelar.
- Estados suportados: awaiting_delivery.
- API/evento: `POST /escrows/:id/mark-delivered`.
- Copy sugerida: "Confirme apenas se recebeu o produto ou serviço combinado."
- Responsabilidade: PSP recolhe a ação; Arkhe atualiza o estado.

## G. Solicitar reembolso
- Objectivo: pedir devolução.
- Conteúdo mínimo: motivo, resumo, CTA.
- Acções: enviar pedido, cancelar.
- Estados suportados: delivery_confirmed, awaiting_delivery conforme regra do fluxo.
- API/evento: `POST /escrows/:id/request-refund`.
- Copy sugerida: "O reembolso foi solicitado."
- Responsabilidade: PSP apresenta o pedido; Arkhe orquestra a instrução.

## H. Abrir disputa
- Objectivo: suspender o fluxo para análise.
- Conteúdo mínimo: motivo, evidência, CTA.
- Acções: abrir disputa, cancelar.
- Estados suportados: awaiting_delivery, delivery_confirmed.
- API/evento: `POST /escrows/:id/open-dispute`.
- Copy sugerida: "Pode abrir uma disputa se houver problema com a entrega."
- Responsabilidade: PSP recolhe evidência; Arkhe regista a disputa.

## I. Comprovativo / histórico
- Objectivo: dar prova e memória do fluxo.
- Conteúdo mínimo: timeline, eventos, instruções, valores, estados.
- Acções: partilhar, descarregar, voltar.
- Estados suportados: any.
- API/evento: `GET /escrows/:id/ledger`, `GET /escrows/:id/payment-instructions`.
- Copy sugerida: "Ver comprovativo".
- Responsabilidade: Arkhe fornece o histórico técnico; PSP controla a apresentação.

## J. Erro / expiração / cancelamento
- Objectivo: recuperar ou encerrar com clareza.
- Conteúdo mínimo: erro, motivo, próxima ação, suporte.
- Acções: tentar novamente, voltar, contactar suporte.
- Estados suportados: cancelled, expired, failed.
- API/evento: relevant webhook or status change.
- Copy sugerida: "O fluxo não pôde ser concluído."
- Responsabilidade: PSP conduz a recuperação; Arkhe expõe o estado.
