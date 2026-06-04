# Ops Runbook — DIGITAL_P2P e PHYSICAL_OTP

## 1. Falha em auto-release DIGITAL_P2P
### Sinais
- Alerta `DIGITAL_P2P_DISPATCH_STALE`.
- Escrows em `DISPATCHED` acima da janela esperada.

### Ações
1. Verificar worker de inspeção (`ESCROW_INSPECTION_WORKER_ENABLED=true`).
2. Validar `ESCROW_DIGITAL_AUTORELEASE_SECONDS`.
3. Consultar `GET /api/v1/admin/ops/inspection-window`.
4. Se necessário, transicionar manualmente para `DELIVERED` (conforme política) e solicitar release.

## 2. OTP bloqueado (PHYSICAL_OTP)
### Sinais
- Alerta `PHYSICAL_OTP_LOCKED_PRESENT`.
- Escrow não avança para `DELIVERED`.

### Ações
1. Confirmar evidências de entrega.
2. Abrir disputa se houver conflito entre as partes.
3. Em caso de reset autorizado, atualizar metadata do escrow removendo lock e reiniciando contador com trilha de auditoria.

## 3. Dead-letter operacional
### Outbox
1. `GET /api/v1/admin/outbox/dead-letter`
2. Investigar `lastError`.
3. `POST /api/v1/admin/outbox/:id/retry` após correção da causa.

### Inbox
1. `GET /api/v1/admin/inbox/dead-letter`
2. Validar assinatura/payload do webhook.
3. `POST /api/v1/admin/inbox/:id/retry`.

## 4. Disputa e resolução
1. Abrir disputa no escrow (`DISPUTE` congela parceiro).
2. Coletar evidências e decisão (`decisionSummary`).
3. Resolver via admin com `RELEASE` ou `REFUND`.
4. Confirmar webhook de sucesso da instrução.
