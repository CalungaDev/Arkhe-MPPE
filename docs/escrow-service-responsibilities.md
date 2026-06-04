# Mapa de responsabilidades do EscrowService

- `EscrowService`: fachada de compatibilidade e orquestração de alto nível.
- `EscrowTransitionService`: regras de transição de estado, auditoria, ledger e proteção de estados finais.
- `PaymentInstructionOrchestrator`: criação e confirmação de instruções de pagamento.
- `LedgerPostingService`: cálculo de fee e postagem de ledger.
- `ReleasePaymentUseCase`: fluxo de release.
- `RefundPaymentUseCase`: fluxo de refund.
- `DisputeUseCase`: resolução de disputa.
- `DepositConfirmationUseCase`: confirmação de depósito via webhook.
