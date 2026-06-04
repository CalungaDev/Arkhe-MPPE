# Go-Live Readiness Checklist (Pilot)

## Segurança e Segredos
- [ ] `NODE_ENV=production` configurado.
- [ ] `SECRETS_PROVIDER` definido para `aws-kms`, `vault` ou `hsm`.
- [ ] `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY_SECRET_NAME` ou `PARTNER_WEBHOOK_SECRET_ENCRYPTION_KEY` configurado.
- [ ] Nenhum segredo crítico em fallback local.
- [ ] Rotação inicial de segredos validada (admin token secret, API pepper, webhook secrets).

## Fluxos Prioritários
- [ ] `DIGITAL_P2P`: `DISPATCHED -> DELIVERED` por timeout validado.
- [ ] `DIGITAL_P2P`: auto-release após janela de inspeção validado.
- [ ] `PHYSICAL_OTP`: entrega com OTP válido validada.
- [ ] `PHYSICAL_OTP`: lock por excesso de tentativas validado.
- [ ] Disputa e resolução admin validadas para ambos os fluxos.

## Operação e Observabilidade
- [ ] `GET /api/v1/admin/ops/dashboard` validado.
- [ ] `GET /api/v1/admin/ops/alerts` validado.
- [ ] `GET /api/v1/admin/ops/inspection-window` validado com paginação/filtro.
- [ ] Alertas críticos ligados a canal operacional (Slack/PagerDuty/email).

## Conciliação e Consistência
- [ ] Reconciliação diária executada sem mismatch crítico aberto.
- [ ] Outbox dead-letter em zero ou com playbook ativo.
- [ ] Inbox dead-letter em zero ou com playbook ativo.
- [ ] Ledger balanceado para amostra de transações dos dois fluxos.

## Qualidade de Release
- [ ] `npm run build` passou.
- [ ] Testes de escrow e operações passaram.
- [ ] Smoke test manual no playground concluído.
