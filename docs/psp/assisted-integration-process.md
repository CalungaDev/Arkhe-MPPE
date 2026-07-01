# 🤝 Arkhe Core — Processo de Integração Assistida para PSPs

> **Versão:** 1.0.0 | **Última atualização:** 2026-06-30  
> **Público-alvo:** Engenheiro dedicado Arkhe, Product Owner Arkhe  
> **Duração estimada:** 4–6 semanas (do kickoff ao go-live)  
> **Documentos relacionados:** [integration-guide.md](./integration-guide.md) · [quickstart.md](../partners/quickstart.md) · [pilot-support.md](../partners/pilot-support.md) · [runbook.md](../operations/runbook.md)

---

## Índice

1. [Visão Geral](#1-visão-geral)
2. [Papéis e Responsabilidades](#2-papéis-e-responsabilidades)
3. [Fases do Processo](#3-fases-do-processo)
4. [Templates de Comunicação](#4-templates-de-comunicação)
5. [Critérios de Conclusão (Definition of Done)](#5-critérios-de-conclusão-definition-of-done)
6. [Procedimentos de Escalação](#6-procedimentos-de-escalação)
7. [Anexos](#7-anexos)

---

## 1. Visão Geral

### 1.1 Objetivo

Levar um PSP ou banco desde a assinatura do contrato até à produção num prazo de **4 a 6 semanas**, com acompanhamento próximo da equipa Arkhe.

### 1.2 Porquê integração assistida?

A primeira integração de um PSP com o Arkhe não é self-service por três razões:

- **O produto é novo** — o mercado angolano não tem referências de orquestração de escrow não-custodial. O PSP precisa de compreender o modelo antes de implementar.
- **O acoplamento é bidirecional** — não é só o PSP a consumir uma API. O Arkhe também consome a API do PSP. Isto exige coordenação nos dois sentidos.
- **A confiança é crítica** — estamos a lidar com movimentação de fundos reais. Cada integração precisa de ser validada manualmente antes de ir a produção.

### 1.3 Princípios

| Princípio | O que significa na prática |
|-----------|---------------------------|
| **Transparência** | O PSP vê o cronograma, os critérios de cada fase e o estado atual |
| **Acompanhamento próximo** | Checkpoint semanal de 30 min + Slack partilhado |
| **Documentação viva** | Os documentos são atualizados com feedback de cada integração |
| **Feedback contínuo** | O PSP reporta dúvidas e dificuldades; nós ajustamos o processo |
| **Responsabilidade partilhada** | Ambas as equipas têm ownership do sucesso |

### 1.4 Timeline

```
Semana 1   Semana 2   Semana 3   Semana 4   Semana 5   Semana 6
┌─────────┬──────────┬──────────┬──────────┬──────────┬──────────┐
│ Kickoff │  Dev     │  Dev     │  E2E     │  Homolog │  Go-Live │
│ Técnico │  Adapter │  Adapter │  Tests   │  Produção│  + Monit │
└─────────┴──────────┴──────────┴──────────┴──────────┴──────────┘
     │          │          │          │          │          │
     ▼          ▼          ▼          ▼          ▼          ▼
   Fase 1     Fase 2     Fase 2     Fase 3     Fase 4     Fase 4
```

---

## 2. Papéis e Responsabilidades

### 2.1 Tabela de Papéis

| Papel | Pessoa | Responsabilidades |
|-------|--------|-------------------|
| **Engenheiro Dedicado (Arkhe)** | `{{nome_eng_arkhe}}` | Ponto de contacto técnico do lado do Arkhe. Revê o adaptador do PSP, responde a dúvidas técnicas em < 4h úteis, conduz as sessões de troubleshooting, valida o checklist de integração, coordena o deploy da configuração do PSP em produção. |
| **Product Owner (Arkhe)** | `{{nome_po_arkhe}}` | Ponto de contacto comercial. Alinha expectativas, gere o cronograma, resolve bloqueios não-técnicos, comunica com o PO do PSP, valida a aceitação final. |
| **Engenheiro (PSP)** | `{{nome_eng_psp}}` | Implementa o adaptador PSP (4 endpoints + webhooks), testa contra o sandbox, reporta progresso nos checkpoints, sinaliza bloqueios atempadamente. |
| **Product Owner (PSP)** | `{{nome_po_psp}}` | Valida requisitos de negócio, garante compliance e KYC, aceita a integração, disponibiliza recursos da equipa técnica. |

### 2.2 Matriz de Responsabilidades (RACI)

| Atividade | Eng. Arkhe | PO Arkhe | Eng. PSP | PO PSP |
|-----------|:----------:|:--------:|:--------:|:------:|
| Fornecer documentação técnica | R | C | I | I |
| Implementar endpoints PSP | I | I | R | A |
| Validar conformidade do adapter | R | I | C | A |
| Testar fluxo completo em sandbox | A | I | R | C |
| Executar checklist de integração | R | I | C | I |
| Configurar PSP em produção | R | A | I | I |
| Aceitar go-live | C | R | C | A |
| Acompanhamento pós-produção | R | C | I | I |

> **R** = Realiza · **A** = Aprova · **C** = Consultado · **I** = Informado

---

## 3. Fases do Processo

### 3.1 Fase 0 — Pré-Integração (Antes do contrato)

**Duração:** 1–2 semanas  
**Estado:** PSP ainda não é cliente, está em avaliação.

**Atividades:**

1. **Equipa Arkhe** envia ao PSP:
   - [PSP Integration Guide](./integration-guide.md)
   - One-pager do Arkhe (visão geral do produto)

2. **Agendar call exploratória** (30 min):
   - Apresentar o conceito de escrow não-custodial.
   - Perceber a infraestrutura do PSP (linguagem, arquitetura, APIs existentes).
   - Esclarecer dúvidas técnicas iniciais.

3. **Se houver interesse mútuo:**
   - Enviar proposta de contrato e NDA.
   - Se o PSP tiver perguntas técnicas avançadas, o Eng. Arkhe pode participar na call.

**Critérios para avançar para Fase 1:**
- Contrato assinado ou em fase final de aprovação.
- PSP confirma que tem capacidade técnica para implementar os endpoints (mesmo que em versão simplificada).
- Canal de comunicação estabelecido (email, Slack prévio).

**Outputs:**
- PSP recebeu e leu o Integration Guide.
- Call exploratória realizada.
- Contrato em andamento.

---

### 3.2 Fase 1 — Kickoff Técnico (Semana 1)

**Duração:** 1 sessão de 1h + setup  
**Estado:** Contrato assinado, PSP pronto para começar.

**Atividades:**

1. **Sessão de kickoff** (1h, presencial ou videochamada):
   - Ordem de trabalhos:
     1. Apresentação da arquitetura Arkhe (15 min).
     2. Walkthrough do PSP Integration Guide (20 min).
     3. Demonstração do sandbox (10 min).
     4. Cronograma e próximos passos (15 min).
   - Agenda da sessão (enviar previamente):
     ```
     ASSUNTO: Kickoff Técnico — Integração Arkhe + {{nome_psp}}
     DATA: {{data_kickoff}}
     PARTICIPANTES: {{nomes_equipa}}

     1. Arquitetura Arkhe e papel do PSP
     2. Interface a implementar (4 endpoints)
     3. Contrato de webhooks
     4. Demonstração do sandbox
     5. Cronograma acordado
     6. Q&A
     ```

2. **Fornecer credenciais de sandbox:**
   - Partner ID: `{{partner_id_sandbox}}`
   - API Key: `{{api_key_sandbox}}`
   - Webhook Secret: `{{webhook_secret_sandbox}}`
   - URL base: `{{base_url_sandbox}}`

3. **Alinhar canal de comunicação:**
   - Slack: canal partilhado `#arkhe-{{codigo_psp}}` no workspace {{workspace_slack}}.
   - Email: `partners@arkhe.co.ao` com cc para Eng. Arkhe.
   - Horário de disponibilidade do Eng. Arkhe: dias úteis, 09:00–18:00 WAT.

4. **Registar no tracking:**
   ```
   PSP: {{nome_psp}}
   Código: {{provider_code}}
   Kickoff: {{data_kickoff}}
   Eng. Arkhe: {{nome_eng_arkhe}}
   Canal Slack: #arkhe-{{codigo_psp}}
   Sandbox ativo: sim
   ```

**Critérios para avançar para Fase 2:**
- Sessão de kickoff realizada.
- PSP confirma que leu o Integration Guide e compreende a interface.
- Canal de comunicação ativo.
- PSP tem acesso ao sandbox e consegue fazer `GET /api/v1/ops/health/live`.

**Outputs:**
- Credenciais de sandbox entregues.
- Canal Slack criado e ativo.
- Cronograma acordado por escrito.
- Sessão de kickoff gravada (se aplicável) e disponível para consulta.

---

### 3.3 Fase 2 — Desenvolvimento do Adaptador (Semanas 2–3)

**Duração:** 2 semanas  
**Estado:** PSP a implementar os 4 endpoints da interface.

**Atividades:**

1. **PSP implementa:**
   - `POST /payments/deposit-intents` — criar intenção de depósito.
   - `POST /payments/releases` — libertar fundos.
   - `POST /payments/refunds` — reembolsar fundos.
   - `GET /payments/status` — consultar estado de instrução.
   - Envio de webhooks HMAC para o sandbox.
   - Validação de assinatura HMAC nos requests recebidos do Arkhe.
   - Idempotência (tratar o mesmo `idempotencyKey` como seguro de repetir).

2. **Equipa Arkhe:**
   - Responde a dúvidas no Slack em < 4h úteis.
   - Se o PSP disponibilizar o código, faz revisão técnica (opcional).
   - Disponibiliza o `RealPspHttpAdapter` como referência adicional.
   - Acompanha o progresso via checkpoints.

3. **Checkpoint semanal** (30 min, todas as quartas-feiras):
   - Ordem de trabalhos padrão:
     ```
     1. O que foi feito esta semana (5 min)
     2. Bloqueios atuais (10 min)
     3. Dúvidas técnicas (10 min)
     4. Próximos passos (5 min)
     ```
   - Slack: manter o ticket de progresso atualizado (ver template na Secção 4.2).

4. **Atualização do Eng. Arkhe no tracking interno:**
   - Estado: `Em desenvolvimento` / `Bloqueado` / `Em testes`.
   - Bloqueios identificados e ações.
   - Próximo checkpoint agendado.

**Critérios para avançar para Fase 3:**
- Todos os 4 endpoints implementados e a responder no ambiente do PSP.
- PSP consegue enviar webhook para o sandbox e receber HTTP 200.
- PSP consegue validar assinatura HMAC de um request simulado.
- No mínimo 1 checkpoint semanal realizado.

**Outputs:**
- Adaptador implementado no ambiente do PSP.
- Endpoints acessíveis a partir da rede do Arkhe (ou VPN estabelecida).
- Webhooks enviados e aceites pelo sandbox.
- Checkpoints realizados e documentados.

---

### 3.4 Fase 3 — Testes End-to-End (Semana 4)

**Duração:** 1 semana  
**Estado:** PSP implementou, vamos validar que tudo funciona.

**Atividades:**

1. **Executar checklist de integração** (25 itens — ver [integration-guide.md](./integration-guide.md#10-checklist-de-integração)):
   - Eng. Arkhe percorre cada item com o PSP.
   - Cada item é marcado como `✅ OK` ou `❌ NOK`.
   - Itens NOK são priorizados e resolvidos antes de avançar.

2. **Testar fluxos principais:**
   - **Fluxo feliz:** Criar escrow → PSP recebe depósito → PSP envia webhook → FUNDS_SECURED → PSP recebe release → PSP envia webhook → RELEASED.
   - **Fluxo de reembolso:** Criar escrow → cancelar → PSP recebe refund → PSP envia webhook → REFUNDED.
   - **Fluxo de falha:** PSP responde com `success: false` no endpoint, ou envia `instructionStatus: FAILED`.

3. **Testar cenários de segurança:**
   - Webhook com assinatura HMAC inválida → rejeitado com 401.
   - Webhook com timestamp expirado → rejeitado com 401.
   - Webhook duplicado (mesmo `providerEventId`) → aceite com `ignored: true`.
   - Request com `idempotencyKey` repetida → mesmo resultado.

4. **Validar reconciliação:**
   - Criar vários escrows com diferentes estados.
   - Confirmar que todas as instruções têm estado consistente no Arkhe e no PSP.
   - Executar consulta de estado (`GET /api/v1/admin/reconciliation/...` se disponível).

5. **Sessão de validação conjunta** (1h):
   - Eng. Arkhe e Eng. PSP percorrem o checklist em conjunto.
   - Cada cenário é demonstrado ao vivo.
   - Resultados registados no tracking.

**Critérios para avançar para Fase 4:**
- Checklist de integração 100% aprovado.
- Fluxo feliz, fluxo de reembolso e fluxo de falha testados com sucesso.
- Cenários de segurança validados.
- Sem bugs críticos identificados (bugs não-críticos podem ser resolvidos em paralelo).

**Outputs:**
- Checklist de integração preenchido e aprovado.
- Relatório de testes end-to-end.
- Bugs identificados (se aplicável) registados no tracking.

---

### 3.5 Fase 4 — Homologação e Go-Live (Semanas 5–6)

**Duração:** 2 semanas  
**Estado:** Tudo validado em sandbox, prontos para produção.

**Atividades:**

1. **Preparação para produção:**
   - Eng. Arkhe configura as variáveis de ambiente do PSP no servidor de produção.
   - PO Arkhe coordena com PO PSP a data de go-live.
   - PSP confirma que o ambiente de produção está pronto (endpoints estáveis, sem alterações de última hora).
   - PSP confirma que os processos de compliance e KYC estão concluídos.

2. **Teste com valores reais (pequenos):**
   - Criar um escrow com montante simbólico (ex.: 100 AOA).
   - Executar fluxo completo com valores reais.
   - Confirmar que o PSP movimenta fundos conforme esperado.
   - Reembolsar o montante no final (para não reter fundos reais durante o piloto).

3. **Monitorização pós-go-live (1 semana):**
   - Alertas ativos: outbox backlog, heartbeats dos workers, erros 5xx.
   - Check-in diário com o PSP nos primeiros 3 dias.
   - Se ocorrerem incidentes, seguir o [pilot-support.md](../partners/pilot-support.md).

4. **Documentar a integração:**
   - Adicionar o PSP ao registry (ficheiro de configuração).
   - Atualizar o runbook com contactos e procedimentos específicos do PSP.
   - Registar lições aprendidas (ver template na Secção 4.4).

**Critérios para conclusão do go-live:**
- Transação real bem-sucedida (criação → depósito → libertação → webhook → estado final).
- 1 semana sem incidentes críticos (downtime, perda de dados, falha de segurança).
- PSP confirma que a integração está estável.
- PO Arkhe e PO PSP assinam a aceitação final.

**Outputs:**
- PSP configurado e ativo em produção.
- Relatório de monitorização pós-go-live.
- Lições aprendidas registadas.
- Aceitação final assinada.

---

## 4. Templates de Comunicação

### 4.1 Email de Kickoff

> **Assunto:** Kickoff Técnico — Integração Arkhe + `{{nome_psp}}`
>
> Olá `{{nome_eng_psp}}` e `{{nome_po_psp}}`,
>
> Estamos prontos para começar a integração do `{{nome_psp}}` com o Arkhe Core.
>
> **Sessão de kickoff:**
> - Data: `{{data_kickoff}}`
> - Duração: 1h
> - Link: `{{link_videochamada}}`
> - Participantes: `{{nomes_participantes}}`
>
> **Agenda:**
> 1. Arquitetura Arkhe e papel do PSP (15 min)
> 2. Walkthrough do PSP Integration Guide (20 min)
> 3. Demonstração do sandbox (10 min)
> 4. Cronograma e próximos passos (15 min)
>
> **Preparação:** Por favor, lê o [PSP Integration Guide](./integration-guide.md) antes da sessão.
>
> **Credenciais de sandbox (entregues na sessão):**
> - URL base: `{{base_url_sandbox}}`
> - Partner ID: `{{partner_id_sandbox}}`
> - Webhook Secret: a entregar durante a sessão (canal seguro)
>
> **Canal de comunicação:** Criámos o canal `#arkhe-{{codigo_psp}}` no Slack para comunicação diária.
>
> **Contactos:**
> - Eng. Arkhe: `{{nome_eng_arkhe}}` (Slack: `{{slack_eng_arkhe}}`)
> - PO Arkhe: `{{nome_po_arkhe}}` (Slack: `{{slack_po_arkhe}}`)
>
> Estamos disponíveis para qualquer dúvida antes da sessão.
>
> 📞 Equipa Arkhe

### 4.2 Relatório de Checkpoint Semanal

Template para o Slack (ou email), a atualizar após cada checkpoint:

```
┌─────────────────────────────────────────────────────────────┐
│  CHECKPOINT SEMANAL — Integração Arkhe + {{nome_psp}}       │
│  Semana {{n}} | {{data}}                                     │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ✅ O que foi feito:                                         │
│  • {{realizado_1}}                                           │
│  • {{realizado_2}}                                           │
│  • {{realizado_3}}                                           │
│                                                             │
│  🚧 Bloqueios:                                               │
│  • {{bloqueio_1}} — Ação: {{acao_1}} — Deadline: {{deadline}}│
│  • {{bloqueio_2}} — Ação: {{acao_2}} — Deadline: {{deadline}}│
│                                                             │
│  📋 Próximos passos (até {{data_proximo}}):                  │
│  • {{passo_1}}                                               │
│  • {{passo_2}}                                               │
│  • {{passo_3}}                                               │
│                                                             │
│  📊 Estado geral: 🟢 No prazo / 🟡 Em risco / 🔴 Bloqueado   │
│                                                             │
│  Próximo checkpoint: {{data_proximo_checkpoint}}             │
└─────────────────────────────────────────────────────────────┘
```

### 4.3 Email de Go-Live

> **Assunto:** `{{nome_psp}}` está em produção no Arkhe 🚀
>
> Olá equipa `{{nome_psp}}`,
>
> A integração do `{{nome_psp}}` com o Arkhe Core está oficialmente em produção!
>
> **Detalhes:**
> - Provider Code: `{{provider_code}}`
> - Data de ativação: `{{data_go_live}}`
> - URL base (produção): `{{base_url_producao}}`
>
> **Checklist pós-go-live:**
> - [ ] Monitorização ativa (próximos 7 dias)
> - [ ] Alerta de outbox backlog configurado
> - [ ] Contactos de emergência confirmados
>
> **Contactos de suporte:**
> - Suporte L1: `partners@arkhe.co.ao` (dias úteis, 09:00–18:00, < 4h)
> - Eng. Arkhe: `{{nome_eng_arkhe}}` (Slack: `{{slack_eng_arkhe}}`)
> - Emergência: `{{contacto_emergencia}}`
>
> **Procedimentos de emergência:**
> - Se o Arkhe detetar falha na entrega de webhooks, o Eng. Arkhe contacta o Eng. PSP no Slack.
> - Se o PSP detetar comportamento anómalo nos requests do Arkhe, contactar pelo Slack ou email.
> - O runbook operacional está disponível em [docs/operations/runbook.md](../operations/runbook.md).
>
> Agradecemos a parceria e estamos disponíveis para continuar a apoiar.
>
> 📞 Equipa Arkhe

### 4.4 Registo de Lições Aprendidas

Template a preencher no final de cada integração:

```markdown
**Lições Aprendidas — Integração {{nome_psp}}**

**Data de conclusão:** {{data}}
**Eng. Arkhe:** {{nome_eng_arkhe}}
**PO Arkhe:** {{nome_po_arkhe}}

### O que correu bem
- {{item_1}}
- {{item_2}}

### O que podia ter corrido melhor
- {{item_1}}
- {{item_2}}

### Sugestões para futuras integrações
- {{sugestao_1}}
- {{sugestao_2}}

### Alterações ao processo
- [ ] Documentação do integration-guide atualizada
- [ ] Templates de comunicação revistos
- [ ] Checklist de integração ajustado
```

---

## 5. Critérios de Conclusão (Definition of Done)

### 5.1 Fase 1 — Kickoff Técnico

- [ ] Sessão de kickoff realizada (1h, com agenda cumprida e atas)
- [ ] PSP recebeu e confirmou leitura do PSP Integration Guide
- [ ] Canal de comunicação ativo (Slack ou email)
- [ ] Cronograma acordado por ambas as partes
- [ ] Credenciais de sandbox entregues por canal seguro
- [ ] PSP consegue executar `curl {{base_url_sandbox}}/api/v1/ops/health/live` com sucesso

### 5.2 Fase 2 — Desenvolvimento do Adaptador

- [ ] `POST /payments/deposit-intents` implementado e funcional
- [ ] `POST /payments/releases` implementado e funcional
- [ ] `POST /payments/refunds` implementado e funcional
- [ ] `GET /payments/status` implementado e funcional
- [ ] PSP envia webhooks para o sandbox com assinatura HMAC válida
- [ ] PSP valida assinatura HMAC nos requests do Arkhe
- [ ] PSP implementou idempotência (mesmo `idempotencyKey` → mesmo resultado)
- [ ] No mínimo 2 checkpoints semanais realizados
- [ ] Eng. Arkhe confirma que os endpoints estão acessíveis e documentados

### 5.3 Fase 3 — Testes End-to-End

- [ ] Checklist de integração (25 itens) 100% aprovado
- [ ] Fluxo feliz: escrow → depósito → FUNDS_SECURED → release → RELEASED
- [ ] Fluxo de reembolso: escrow → cancelamento → refund → REFUNDED
- [ ] Fluxo de falha: `instructionStatus: FAILED` tratado corretamente
- [ ] Webhook com assinatura inválida → 401
- [ ] Webhook com timestamp expirado → 401
- [ ] Webhook duplicado → `ignored: true`
- [ ] Idempotência verificada (request repetido)
- [ ] Sem bugs críticos por resolver

### 5.4 Fase 4 — Homologação e Go-Live

- [ ] Configuração de produção concluída (variáveis de ambiente, registry)
- [ ] Transação real bem-sucedida (montante simbólico)
- [ ] Compliance e KYC validados pelo PO PSP
- [ ] Alertas e monitorização ativos em produção
- [ ] 7 dias sem incidentes críticos
- [ ] Contactos de emergência confirmados
- [ ] Lições aprendidas registadas
- [ ] Aceitação final assinada pelo PO Arkhe e PO PSP

---

## 6. Procedimentos de Escalação

### 6.1 Bug no Arkhe encontrado pelo PSP

**Cenário:** O PSP encontra um comportamento inesperado no Arkhe (ex.: validação incorreta, erro 500 inesperado, webhook que não devia ter sido rejeitado).

**Procedimento:**

1. **Eng. PSP** reporta no Slack com:
   - Request ID (`x-request-id`) do erro.
   - Payload enviado.
   - Timestamp.
   - Comportamento esperado vs. observado.

2. **Eng. Arkhe** (resposta em < 4h úteis):
   - Confirma a receção do reporte.
   - Reproduz o bug localmente (ou no sandbox).
   - Se for bug confirmado: abre issue no GitHub com label `bug` e `psp-integration`.
   - Informa o PSP do número do issue e tempo estimado de correção.
   - Prioriza: bugs que bloqueiam o PSP são resolvidos em < 2 dias úteis.

3. **Se a correção demorar > 2 dias:**
   - PO Arkhe comunica ao PO PSP com plano de mitigação temporário (se existir).
   - A checkpoint semanal pode ser antecipada para alinhar.

### 6.2 PSP não cumpre prazos

**Cenário:** O checkpoint semanal revela que o PSP está atrasado em relação ao cronograma.

**Procedimento:**

1. **Eng. Arkhe** no checkpoint:
   - Identifica a causa do atraso (falta de recursos, dúvidas técnicas, bloqueio externo).
   - Regista no relatório de checkpoint com estado `🟡 Em risco`.

2. **Se o atraso for > 1 semana:**
   - PO Arkhe agenda reunião com PO PSP para ajustar cronograma.
   - Podem ser acionadas medidas:
     - Checkpoints extra (2x por semana).
     - Sessão de pair-programming com Eng. Arkhe.
     - Simplificação do âmbito (se aplicável).

3. **Se o atraso for crítico (risco de > 2 semanas):**
   - PO Arkhe escalona internamente para gestão de produto.
   - PO PSP reavalia prioridades da equipa técnica.

### 6.3 Divergência técnica

**Cenário:** O PSP e o Arkhe têm interpretações diferentes sobre o contrato técnico (ex.: formato do campo, semântica de estados).

**Procedimento:**

1. **Eng. Arkhe** tenta resolver no Slack:
   - Abre um tópico no canal `#arkhe-{{codigo_psp}}`.
   - Partilha o extracto do Integration Guide que cobre o ponto em questão.
   - Se necessário, faz uma chamada rápida (15 min) para alinhar.

2. **Se não for resolvido no Slack:**
   - Agenda sessão de troubleshooting dedicada (1h).
   - Participam: Eng. Arkhe, Eng. PSP, PO Arkhe (se houver impacto comercial).
   - O objetivo é sair da sessão com uma decisão clara e documentada.

3. **Se a divergência exigir alteração ao Integration Guide:**
   - Eng. Arkhe atualiza o guia.
   - Comunica a alteração ao PSP e aos restantes PSPs em integração.
   - Regista como lição aprendida.

### 6.4 Matriz de Escalação

| Situação | Primeiro contacto | Prazo | Escalado para |
|----------|------------------|-------|---------------|
| Dúvida técnica (bloqueio leve) | Slack | < 4h úteis | — |
| Bug no Arkhe (confirmado) | Slack + GitHub issue | < 2 dias úteis | PO Arkhe (se > 2 dias) |
| Atraso no cronograma | Checkpoint semanal | < 1 semana | PO Arkhe + PO PSP |
| Divergência técnica | Slack + sessão dedicada | < 1 semana | Eng. Arkhe (decisão final) |
| Incidente de segurança | Slack + telefone | < 1h | PO Arkhe + gestão produto |
| Falha de infraestrutura | Slack + telefone | < 1h | Eng. Arkhe + operações |

---

## 7. Anexos

### 7.1 Checklist Resumo por Fase

```markdown
**Integração {{nome_psp}} — Estado Geral**

**Provider Code:** {{provider_code}}
**Início:** {{data_inicio}}
**Go-Live previsto:** {{data_go_live_prevista}}

| Fase | Estado | Data conclusão |
|------|--------|----------------|
| Fase 0 — Pré-Integração | {{✅ / ⏳ / ❌}} | {{data}} |
| Fase 1 — Kickoff Técnico | {{✅ / ⏳ / ❌}} | {{data}} |
| Fase 2 — Desenvolvimento | {{✅ / ⏳ / ❌}} | {{data}} |
| Fase 3 — Testes E2E | {{✅ / ⏳ / ❌}} | {{data}} |
| Fase 4 — Homologação e Go-Live | {{✅ / ⏳ / ❌}} | {{data}} |
```

### 7.2 Guia Rápido para o Engenheiro Dedicado Arkhe

**Antes do kickoff:**
- [ ] Ler o [PSP Integration Guide](./integration-guide.md) na totalidade.
- [ ] Confirmar que o sandbox está operacional.
- [ ] Preparar credenciais de sandbox (Partner ID, API Key, Webhook Secret).
- [ ] Criar canal Slack `#arkhe-{{codigo_psp}}`.
- [ ] Convidar o Eng. PSP e PO PSP para o canal.

**Durante o desenvolvimento:**
- [ ] Responder a dúvidas no Slack em < 4h úteis.
- [ ] Agendar checkpoints semanais (30 min, quartas-feiras).
- [ ] Manter o tracking atualizado após cada checkpoint.

**Antes do go-live:**
- [ ] Checklist de integração 100% aprovado.
- [ ] Variáveis de ambiente configuradas em produção.
- [ ] Contactos de emergência confirmados.
- [ ] Monitorização ativa.

**Após o go-live:**
- [ ] Check-in diário nos primeiros 3 dias.
- [ ] Relatório de 1 semana sem incidentes críticos.
- [ ] Lições aprendidas registadas.

### 7.3 Referências

| Documento | Link |
|-----------|------|
| PSP Integration Guide | [integration-guide.md](./integration-guide.md) |
| Guia de Integração Rápida (parceiros) | [quickstart.md](../partners/quickstart.md) |
| Runbook de Suporte ao Parceiro | [pilot-support.md](../partners/pilot-support.md) |
| Runbook Operacional | [runbook.md](../operations/runbook.md) |
| Postman Collection | [arkhe.postman_collection.json](../partners/arkhe.postman_collection.json) |
| Script de Verificação HMAC | [verify-webhook-signature.sh](../../scripts/verify-webhook-signature.sh) |
