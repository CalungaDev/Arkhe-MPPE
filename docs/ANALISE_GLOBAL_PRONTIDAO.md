# Análise Global de Prontidão e Limpeza — Arkhe Core

> **Data:** 2026-07-01
> **Versão:** 0.1.0
> **Analista:** Revisão automatizada de código-fonte e arquitetura

---

## Sumário Executivo

O Arkhe Core é um motor de orquestração de escrow não-custodial com arquitetura sólida, segurança
bem pensada e cobertura de testes acima da média para um projeto em fase piloto. A implementação
revela maturidade em pontos críticos: validação HMAC, hash chain do ledger, isolamento de parceiros,
idempotência e graceful shutdown.

No entanto, o projeto sofre de **excesso de abstração precoce**, **código duplicado** e **configurações
fantasma** — sinais típicos de engenharia antecipatória para cenários multi-parceiro e multi-provider
que ainda não existem. O resultado é um código mais difícil de navegar, testar e operar do que devia
para o estágio atual.

**Problema mais crítico:** dois workers (`OutboxWorker` + `WebhookDispatcherWorker`) executam a
mesma lógica (`outboxService.processPendingEvents()`) em paralelo, ambos com cron de 1 segundo.
Isto causa contenção, duplicação de processamento e risco de condições de corrida no outbox.

---

## Score de Prontidão (0-10)

| Dimensão                | Peso | Pontuação | Notas |
|-------------------------|------|-----------|-------|
| Completude funcional    | 25%  | 7/10      | Motor de escrow funcional; estratégias PHYSICAL_OTP, DIGITAL_P2P incompletas |
| Segurança               | 20%  | 8/10      | HMAC, rate limiting, allowlist, hash chain, produção-safe. Falta auditoria CSP |
| Confiabilidade          | 15%  | 6/10      | Idempotência boa; retry serializável; workers duplicados comprometem fiabilidade |
| Operações               | 15%  | 5/10      | Health checks existem; faltam métricas de negócio, dashboards, logging estruturado |
| Documentação            | 10%  | 7/10      | Documentação de parceiro boa; runbook extenso; docs Swagger desligadas por defeito |
| Testes                  | 10%  | 7/10      | 72+ ficheiros de teste; mas sem testes de carga automatizados no CI |
| CI/CD e deploy          | 5%   | 6/10      | CI funcional; staging deploy existe; sem produção; smoke tests básicos |
| **Score global**        | 100% | **6.7/10** | Aceitável para piloto; requer correções antes de produção |

---

## Problemas Críticos (Bloqueadores)

### CRIT-01: Workers duplicados causam contenção no outbox

**Ficheiro:** `src/modules/webhooks/webhooks.module.ts` (linhas 24-33)
**Descrição:** `OutboxWorker` e `WebhookDispatcherWorker` são ambos registados e ambos executam
`outboxService.processPendingEvents()` em cron de 1 segundo (`CronExpression.EVERY_SECOND`).
`OutboxWorker` é o worker original; `WebhookDispatcherWorker` foi adicionado depois com um nome
mais descritivo mas sem remover o original. Isto causa:
  - Duas threads a disputar os mesmos eventos com locks distribuídos
  - Logs duplicados e concorrência desnecessária no banco de dados
  - Risco de dead letter duplicada

**Sugestão:** Remover `OutboxWorker` do módulo (ou `WebhookDispatcherWorker`) e manter apenas um.
Se a intenção era renomear, completar a migração.

### CRIT-02: EscrowDecisionEngine não é utilizado em nenhum fluxo

**Ficheiro:** `src/modules/escrow/domain/decision-engine/escrow-decision-engine.ts`
**Descrição:** O `EscrowDecisionEngine` contém lógica completa de decisão de transições de estado,
mas nenhum serviço o invoca. Todas as transições passam diretamente por `EscrowTransitionService`
que chama `canTransition()` e `assertActorCanTransition()` inline. O motor de decisão é código morto.

**Sugestão:** Remover o `EscrowDecisionEngine` ou integrá-lo no `EscrowTransitionService`. Se a
intenção era ter uma camada extra de validação, ela nunca foi conectada.

### CRIT-03: Demo module removido do source mas presente no dist

**Ficheiro:** `src/modules/demo/` não existe; `dist/modules/demo/` existe
**Descrição:** Os ficheiros fonte do módulo demo foram removidos (não existem em `src/`), mas os
ficheiros compilados permanecem em `dist/`. O módulo não é importado no `AppModule`, mas a
presença do `dist` obsoleto pode causar confusão e falsos positivos em ferramentas de análise.

**Sugestão:** Remover `dist/modules/demo/` e decidir se o módulo demo deve ser reimplementado
ou oficialmente deprecated.

### CRIT-04: Configurações de workers não documentadas mas validadas em produção

**Ficheiro:** `src/common/safety/production-safety.service.ts` (linhas 102-167)
**Descrição:** Várias variáveis de ambiente são validadas no `ProductionSafetyService` mas não
existem em nenhum `.env.example`:
- `PAYMENT_MODE` (validado como `production` vs `sandbox` mas nunca definido)
- `OPS_INTERNAL_IP_ALLOWLIST` / `OPS_INTERNAL_ALLOWED_IPS`
- `DEPOSIT_EXPIRATION_WORKER_ENABLED`, `RECONCILIATION_WORKER_ENABLED`,
  `LEDGER_INTEGRITY_WORKER_ENABLED`, `ESCROW_AUTO_RELEASE_WORKER_ENABLED`,
  `PAYMENT_INSTRUCTION_RECONCILIATION_WORKER_ENABLED`

Isto significa que em produção, o safety pode falhar com erros enigmáticos porque as configs
esperadas não estão documentadas para quem faz deploy.

**Sugestão:** Adicionar TODAS as variáveis validadas aos ficheiros `.env.production.example`
e `.env.example`. Documentar o propósito de cada uma.

### CRIT-05: Transicao FUNDS_SECURED -> DELIVERED na state machine sem DISPATCHED

**Ficheiro:** `src/modules/escrow/domain/state-machine/escrow-state-machine.ts` (linha 18)
**Descrição:** A linha `FUNDS_SECURED: ['DISPATCHED', 'DELIVERED', 'DISPUTE', 'REFUND_PENDING', MANUAL_REVIEW]`
permite `FUNDS_SECURED -> DELIVERED` sem passar por DISPATCHED. Isto pode ser um erro de domínio:
como é que algo é entregue sem ter sido expedido?

**Sugestão:** Avaliar com o business owner se `FUNDS_SECURED -> DELIVERED` é um caso de uso
legítimo (ex.: bens digitais sem expedição física). Se não for, remover da state machine.

---

## Problemas Médios (Resolver Antes de Produção)

### MED-01: Duas implementações do mesmo worker webhook config

**Ficheiro:** `src/modules/webhooks/application/operational.config.ts`
**Descrição:** `readWebhookDispatcherWorkerConfig()` lê `WEBHOOK_DISPATCHER_WORKER_ENABLED` com
fallback para `OUTBOX_WORKER_ENABLED`. Isto cria um acoplamento confuso entre duas variáveis
que supostamente controlam workers diferentes. Com `OUTBOX_WORKER_ENABLED=true` e
`WEBHOOK_DISPATCHER_WORKER_ENABLED=false`, o dispatcher ainda arranca.

**Sugestão:** Simplificar: manter um único worker de outbox e uma única flag
(`OUTBOX_WORKER_ENABLED`). Remover o `WebhookDispatcherWorker`.

### MED-02: EscrowPolicyEngine e ReleasePolicyService sao dead code funcional

**Ficheiros:**
- `src/modules/escrow/domain/policy/escrow-policy-engine.ts`
- `src/modules/escrow/application/services/release-policy.service.ts`
- `src/modules/escrow/application/escrow-auto-release.worker.ts`
- `src/modules/escrow/infrastructure/adapters/escrow-policy.repository.ts`

**Descrição:** Estas classes implementam um sistema de políticas de escrow (auto-release,
partial refund, etc.) que nunca é ativado. O `EscrowPolicyController` está comentado.
As tabelas `escrow_policies` existem no schema mas raramente são populadas. O
`EscrowAutoReleaseWorker` depende de `InspectionSession` que nunca é criado porque a transição
para `INSPECTION_WINDOW` não existe na state machine.

**Sugestão:** Decidir se as políticas de escrow são para o MVP ou para depois. Se não forem
para o piloto, remover workers, serviços e tabelas para reduzir complexidade.

### MED-03: Estado FULFILLMENT_PENDING e INSPECTION_WINDOW inacessiveis

**Ficheiro:** `prisma/schema.prisma` (enum `EscrowStatus`) e
`src/modules/escrow/domain/state-machine/escrow-state-machine.ts`

**Descrição:** Os estados `FULFILLMENT_PENDING` e `INSPECTION_WINDOW` existem no enum do Prisma
mas não há transições definidas para eles na state machine. Nenhum código tenta transitar para
estes estados. São dead states na base de dados.

**Sugestão:** Remover do enum ou implementar as transições em falta. Se são para versões futuras,
comentar com `// FUTURE` para clarificar intenção.

### MED-04: Variables de ambiente com nomes inconsistentes

**Problema:** `PARTNER_AUTH_FAILURE_ALERT_THRESHOLD` (usado no código) vs
`PARTNER_SIGNATURE_FAILURE_ALERT_THRESHOLD` (documentado no `.env.example`).
O mesmo para `*_WINDOW_SECONDS`. Isto sugere que o código refatorou o nome da variável
mas o ficheiro de exemplo não foi atualizado.

**Sugestão:** Unificar nomenclatura e atualizar `.env.example`.

### MED-05: InternalOperationsAuthGuard usa x-internal-api-key enquanto outros endpoints usam Bearer

**Ficheiro:** `src/common/guards/internal-operations-auth.guard.ts`
**Descrição:** O guard de operações internas usa `x-internal-api-key` header enquanto o admin
auth guard usa `Authorization: Bearer <token>`. Isto são dois padrões diferentes para o mesmo
tipo de proteção. O `staging-deploy.yml` configura `OPS_INTERNAL_API_KEY` mas não há
documentação clara sobre como usar.

**Sugestão:** Decidir um padrão único (recomendado: Bearer token) para todos os endpoints
internos ou documentar a diferença.

### MED-06: Audit-export module com complexidade excessiva para o estagio

**Ficheiro:** `src/modules/audit-export/`
**Descrição:** O módulo de exportação de auditoria contém 3 storage adapters (local, worm-local,
s3-object-lock) e 3 signing adapters (local, secrets, kms). Validação de produção exige WORM.
Isto é over-engineering para MVP.

**Sugestão:** Reduzir para apenas `local` storage + `local` signing. Adicionar WORM/KMS apenas
quando um parceiro ou auditor o exigir.

### MED-07: EscrowAdminController com POST e GET para verify-ledger-chain

**Ficheiro:** `src/modules/escrow/interfaces/escrow-admin.controller.ts` (linhas 96-126)
**Descrição:** O endpoint `verify-ledger-chain` está duplicado em POST e GET com a mesma
lógica. Isto viola o princípio REST.

**Sugestão:** Manter apenas GET. Se POST era para compatibilidade, avaliar necessidade.

### MED-08: Testes sem cobertura para cenários de falha de workers

**Descrição:** Existem 72+ ficheiros de teste com boa cobertura unitária, mas não há testes
que validem o comportamento dos workers em cenários de falha concorrente (lock contention,
lease expiration, crash recovery).

**Sugestão:** Adicionar testes de integração específicos para cada worker.

---

## Problemas Baixos (Resolver Quando Houver Tempo)

### LOW-01: Metodo extractArkheFeeMinor no EscrowService nao utilizado

**Ficheiro:** `src/modules/escrow/application/escrow.service.ts` (linha 268)
**Descrição:** O método privado `extractArkheFeeMinor` está definido mas nunca é chamado.
`LedgerPostingService` tem o seu próprio.

**Sugestão:** Remover o método não utilizado.

### LOW-02: PartnerPaymentProviderStatus.DISABLED nunca usado

**Ficheiro:** `prisma/schema.prisma` (enum `PartnerPaymentProviderStatus`)
**Descrição:** O enum tem `ACTIVE | DISABLED` mas o código nunca usa `DISABLED`.

**Sugestão:** Simplificar o enum se não for usado.

### LOW-03: Dois padroes diferentes de comparacao segura

**Ficheiros:** `src/common/utils/api-key.util.ts` e `src/common/guards/internal-operations-auth.guard.ts`
**Descrição:** A comparação de hashes é feita com `safeCompareHash` (com pepper) num sítio e
com `timingSafeEqual` manual (sem pepper) noutro.

**Sugestão:** Unificar ambos para usar a mesma função com pepper.

### LOW-04: Script baseline-existing-db.sh nao referenciado em docs

**Ficheiro:** `scripts/baseline-existing-db.sh`
**Descrição:** Script existe mas não é mencionado em nenhuma documentação operacional.

**Sugestão:** Documentar no runbook ou remover se obsoleto.

### LOW-05: Ficheiros AppData/ no repositorio

**Ficheiro:** `AppData/Local/Microsoft/Windows/Explorer/iconcache_*.db`
**Descrição:** Cache de ícones do Windows Explorer está incluído no repositório git.

**Sugestão:** Adicionar `AppData/` ao `.gitignore` e remover do tracking.

### LOW-06: EscrowEvidenceType.CHAT_EXPORT nunca usado

**Ficheiro:** `prisma/schema.prisma` (enum `EscrowEvidenceType`)
**Descrição:** O valor `CHAT_EXPORT` existe no enum mas nunca é referenciado no código.

**Sugestão:** Remover ou documentar para uso futuro.

---

## Referências Quebradas

| Severidade | Ficheiro | Linha | Descrição | Sugestão |
|------------|----------|-------|-----------|----------|
| MED | `src/common/safety/production-safety.service.ts` | 102 | `PAYMENT_MODE` validado mas não definido em nenhum `.env.*` | Adicionar aos exemplos |
| MED | `.env.example` | — | Vars `RECONCILIATION_*` e worker flags não documentadas | Adicionar todas |
| LOW | `package.json` | — | `lint` chama `eslint` sem config presente | Adicionar `.eslintrc` |
| LOW | `docs/partners/pilot-access.md` | — | Documento refere `http://<IP>` em vez de HTTPS | Atualizar para staging real |

---

## Codigo Morto e Excessos

### Modulos e Servicos Nao Utilizados (lista completa)

- `EscrowDecisionEngine` — nunca invocado
- `EscrowPolicyEngine` — dead code (via `EscrowAutoReleaseWorker` que nunca corre)
- `EscrowAutoReleaseWorker` — depende de `INSPECTION_WINDOW` que não existe na SM
- `ReleasePolicyService` — só usado pelo worker acima
- `EscrowPolicyRepository` — só usado pelo worker acima
- `InspectionSessionRepository` — só usado pelo worker acima
- `EscrowEvidenceRepository` — nunca usado em fluxo ativo
- `TimelineService` — registado no módulo mas nunca importado
- `PaymentInstructionReconciliationWorker` — sem config para ativar
- `KmsAuditSigningAdapter`, `SecretsAuditSigningAdapter` — apenas para produção multi-região
- `S3ObjectLockAuditStorageAdapter`, `WormLocalAuditStorageAdapter` — apenas WORM mode
- 7 controllers comentados (Admin dashboards para sprints futuras)

### Estados de Escrow Inacessiveis

- `DRAFT` — não há transição para este estado
- `FULFILLMENT_PENDING` — não existe na state machine
- `INSPECTION_WINDOW` — não existe na state machine

### Enums e Tipos Nao Utilizados

- `EscrowEvidenceType.CHAT_EXPORT` — nunca referenciado
- `AuditAction.INSPECTION_STARTED`, `INSPECTION_ACCEPTED`, `INSPECTION_REJECTED`, `INSPECTION_AUTO_RELEASED` — nunca registados

---

## Recomendacoes Prioritarias (Proximas 2 Semanas)

### Semana 1: Correcoes Criticas

1. **Remover worker duplicado** — Desregistar `OutboxWorker` ou `WebhookDispatcherWorker` em `webhooks.module.ts`
2. **Remover EscrowDecisionEngine** — Integrar no fluxo ou apagar
3. **Resolver env vars** — Unificar `AUTH_FAILURE` vs `SIGNATURE_FAILURE`; adicionar todas as vars ao `.env.example`
4. **Documentar `PAYMENT_MODE`** — Decidir entre `sandbox` ou `production` e adicionar aos exemplos
5. **Limpar AppData/** do repositorio — `.gitignore` + `git rm --cached`

### Semana 2: Reducao de Complexidade

6. **Simplificar audit-export** — Reduzir a apenas storage/signing local
7. **Decidir futuro das politicas de escrow** — Remover se não for para piloto
8. **Resolver estados inacessiveis** — Remover `FULFILLMENT_PENDING`, `INSPECTION_WINDOW`, `DRAFT`
9. **Adicionar testes de worker** — 1 teste de integração por worker
10. **Auditar documentacao de partner** — Garantir URLs HTTPS reais

---

## Resumo de Problemas por Severidade

| Severidade | Quantidade | Ação |
|------------|-----------|------|
| Critico | 5 | Resolver antes de qualquer deploy de produção |
| Médio | 8 | Resolver antes de produção ou na primeira sprint pós-piloto |
| Baixo | 6 | Resolver quando houver tempo |
| **Total** | **19** | |

---

*Relatório gerado automaticamente com base em análise estática de código fonte
e configuração do projeto Arkhe Core. Data: 2026-07-01.*
