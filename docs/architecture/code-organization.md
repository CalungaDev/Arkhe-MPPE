# Organização de Código — Arkhe Escrow Core

## Objetivo
Reduzir acoplamento, separar responsabilidades e permitir evolução segura (produto, risco, operações e integrações) sem concentrar regras no `EscrowService`.

## Estrutura alvo (backend)
```text
src/
  common/                  # cross-cutting (errors, guards, pipes, utils)
  modules/
    <bounded-context>/
      domain/              # entidades, VOs, políticas e regras puras
      application/         # casos de uso e orquestração transacional
      infrastructure/      # Prisma/adapters/providers externos
      interfaces/          # controllers, DTOs, presenters (HTTP)
```

## Regras de fronteira
1. `domain` não depende de NestJS, Prisma ou HTTP.
2. `application` pode depender de `domain`, nunca de `interfaces`.
3. `interfaces` só mapeia request/response e chama `application`.
4. `infrastructure` implementa portas (repositórios/adapters), sem regra de negócio.
5. Regra financeira/estado deve nascer em `domain` (policy/state-machine) e só ser orquestrada em `application`.

## O que fica no Core (obrigatório)
- Máquina de estados de escrow.
- Políticas de disputa, janela de inspeção, OTP e idempotência.
- Validações críticas de multi-tenancy (`partnerId`), auditoria e ledger.

## O que sai do Core (não deve ficar misturado)
- Formatação de resposta HTTP.
- Detalhes de UI/playground.
- Lógica específica de provider PSP (ficar em adapters).
- Conversões de payload/webhook (ficar em interfaces/infrastructure).

## Fase 1 (imediata)
- Extrair helpers de metadados OTP para `domain/metadata`.
- Reduzir tamanho de services “god object” (ex.: `EscrowService`) por responsabilidade.
- Consolidar convenções em docs e segui-las em novas features.

## Fase 2
- Criar casos de uso separados:
  - `create-escrow.use-case`
  - `transition-escrow-status.use-case`
  - `resolve-dispute.use-case`
  - `reset-delivery-otp-lock.use-case`
- Manter `EscrowService` como façade temporária até a migração completa.

## Fase 3
- Aplicar a mesma disciplina em `operations`, `webhooks` e `reconciliation`.
- Definir métricas de qualidade: tamanho máximo de service, cobertura por contexto e tempo de onboarding.
