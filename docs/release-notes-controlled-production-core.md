# Release Notes - Controlled Production Core Sprint

## O que foi alterado
- Tratamento central de erros de PSP com `classifyProviderError` e política de `UNKNOWN` para falhas ambíguas.
- Retry padrão para transações serializáveis com `withSerializableRetry` e logs de retry/exaustão.
- Throttling em duas fases (pre-auth e pos-auth), bloqueando poisoning por `x-partner-id`.
- Novo modulo `payments` com adapter contract, registry e orchestrator para multi-PSP por parceiro.
- Novo modulo `reconciliation` com `ReconciliationRun`/`ReconciliationItem`, worker e endpoints admin.
- Outbox com paralelismo controlado por `aggregateId`, concorrencia configuravel e endpoint admin de `DEAD_LETTER`.
- Novo modulo `audit-export` com export JSONL local, hash encadeado de lote, assinatura e verificacao.
- Ampliação do schema Prisma para provider config por parceiro, reconciliação e exportação de auditoria.
- SDK e playground alinhados com as rotas atuais de escrow e simulação sandbox.
- `webhookSecret` do parceiro passa a ser persistido cifrado em envelope AES-GCM, com suporte à leitura legada para rotação progressiva.

## Riscos mitigados
- Falha ambígua de PSP deixando o estado financeiro incorreto.
- Poisoning de quota por header forjado.
- Falhas intermitentes `P2034` sem retry padrão.
- Divergência Arkhe x PSP x Ledger sem trilha operacional.
- Exportação de auditoria sem evidência de integridade verificável.
- Segredo de webhook do parceiro exposto em plaintext no banco.

## Como testar
- `npm run build`
- `npm test -- --runInBand`
- Smoke test no playground usando `mark-dispatched`, `mark-delivered`, `request-release`, `request-refund` e simulação sandbox por `paymentInstructionId`.

## Limitacoes restantes
- Somente `SandboxPspAdapter` está disponível no código-fonte; integrações reais permanecem fora do escopo até assinatura formal com PSP.
- Reconcilição v1 está centrada em `PaymentInstruction`; enriquecimentos de statement completo por PSP podem evoluir.
- O worker de outbox usa controle de intervalo por software sobre cron de 1s.
- `EscrowService` continua grande, embora a resolução de provider tenha sido extraída para um serviço dedicado e os requests financeiros do parceiro tenham sido encapsulados em use cases.

## Proximos passos
- Integrar o primeiro adapter PSP real com contrato, mapeamento de erros e reconciliação próprios.
- Expandir a extração do `EscrowService` para políticas de confirmação financeira e comandos de dispute resolution.
- Evoluir a exportação de auditoria para storage WORM/KMS/HSM sem alterar contratos de domínio.
