# 🛠️ Arkhe Core — Runbook de Suporte ao Parceiro Piloto

> **Versão:** 1.0.0  
> **Última atualização:** 2026-06-30  
> **Público-alvo:** Equipa de suporte de primeira linha  
> **Documentos relacionados:** [runbook.md](../operations/runbook.md) · [quickstart.md](./quickstart.md) · [pilot-access.md](./pilot-access.md) · [onboard-pilot-partner.sh](../../scripts/onboard-pilot-partner.sh)

---

## Índice

1. [Canais de Comunicação](#1-canais-de-comunicação)
2. [Procedimentos de Diagnóstico](#2-procedimentos-de-diagnóstico)
3. [Procedimentos de Escalação](#3-procedimentos-de-escalação)
4. [Modelos de Resposta](#4-modelos-de-resposta)
5. [Métricas de Acompanhamento do Piloto](#5-métricas-de-acompanhamento-do-piloto)
6. [Anexos](#6-anexos)

---

## 1. Canais de Comunicação

### 1.1 Canais Oficiais

| Canal | Detalhes | Uso |
|-------|----------|-----|
| **Email** | `partners@arkhe.co.ao` | Questões não urgentes, relatórios, documentação |
| **Slack** | Canal partilhado `#arkhe-piloto` (convidar parceiro) | Questões rápidas, dúvidas de API, debug |
| **Telefone (emergência)** | Fornecido durante onboarding | Apenas para falhas totais de serviço |
| **Portal de suporte** | `https://support.arkhe.co.ao` (opcional) | Submissão de tickets, histórico |

### 1.2 Horário de Disponibilidade

| Nível | Dias | Horário (WAT) | Tempo de Resposta |
|-------|------|----------------|-------------------|
| **Questões gerais** | Segunda a Sexta | 09:00 – 18:00 | < 24 horas |
| **Questões críticas** | Segunda a Sexta | 09:00 – 18:00 | < 4 horas |
| **Emergência (falha total)** | 24/7 (plantão) | Qualquer hora | < 1 hora |

> **WAT = West Africa Time (UTC+1).** Durante o piloto, o plantão de emergência está disponível através do contacto telefónico fornecido ao parceiro.

### 1.3 Quem Faz o Quê

| Função | Responsável | Responsabilidades |
|--------|-------------|-------------------|
| **Ponto de contacto principal** | [Nome] | Resposta inicial, diagnóstico L1, acompanhamento |
| **Suporte L1** | [Nome / equipa] | Configuração, credenciais, dúvidas de documentação |
| **Engenharia L2** | [Nome / equipa] | Bugs, lógica de negócio, degradação |
| **Arquitetura L3** | [Nome] | Segurança, perda de dados, falha de infraestrutura |
| **Plantão (fora de horas)** | [Rota] | Emergências, falha total do serviço |

### 1.4 Etiqueta de Comunicação

- **Sempre** responder no primeiro contacto a confirmar receção ("Recebemos o teu pedido, vamos analisar").
- Incluir o número do ticket (ex.: `ARKHE-PILOTO-001`) em todas as comunicações.
- Usar linguagem clara, sem jargão técnico desnecessário.
- Se não sabes a resposta, diz "Não sei, mas vou descobrir e volto a ti em X tempo" — nunca inventes.
- Documentar cada interação no registo do piloto (Secção 5).

---

## 2. Procedimentos de Diagnóstico

Cada procedimento segue a mesma estrutura:

> **Sintoma** → **Causa Provável** → **Diagnóstico** → **Resolução** → **Resposta ao Parceiro**

---

### 2.1 "Webhook não está a chegar"

**Sintoma:** O parceiro reporta que não recebe notificações de mudança de estado dos escrows. Ou o outbox backlog está a crescer sem entrega.

**Causas prováveis:**
1. URL do webhook do parceiro está incorreto ou inacessível
2. Firewall do parceiro está a bloquear as requests do Arkhe
3. Outbox worker está desligado ou com falhas
4. Evento foi para dead letter após várias tentativas falhadas
5. SSL/TLS mismatch (certificado expirado ou auto-assinado não aceite)

**Diagnóstico (L1):**

```bash
# 1. Verificar se o outbox worker está ativo
curl -s -H "x-internal-api-key: $OPS_INTERNAL_API_KEY" \
  http://localhost:3000/api/v1/ops/health/ready | jq '.checks.workers'

# 2. Verificar backlog do outbox para o parceiro
# (Query SQL na base de dados)
sudo -u postgres psql -d arkhe_core -c "
  SELECT status, COUNT(*) as total
  FROM outbox_events
  WHERE partner_id = '<PARTNER_ID>'
  GROUP BY status;
"

# 3. Verificar dead letter events
curl -s "http://localhost:3000/api/v1/admin/outbox/dead-letter" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data[] | {id, eventType, status, failureCount}'

# 4. Verificar URL de webhook configurado para o parceiro
# (ver na base de dados ou endpoint de admin)

# 5. Simular entrega de webhook para testar conectividade
curl -v -X POST "https://<PARCEIRO_WEBHOOK_URL>" \
  -H "Content-Type: application/json" \
  -d '{"test": true}' 2>&1 | grep -E "HTTP/|Connected|failed"
```

**Resolução:**

1. Se o worker estiver desligado: ativar `WEBHOOK_DISPATCHER_WORKER_ENABLED=true` e reiniciar o app.
2. Se o evento estiver em dead letter: reenviar manualmente.
3. Se o URL estiver incorreto: atualizar configuração de webhook do parceiro.
4. Se a firewal do parceiro estiver a bloquear: coordenar com o parceiro para permitir o IP do servidor staging.

```bash
# Reenviar eventos de dead letter
curl -s -X POST "http://localhost:3000/api/v1/admin/outbox/dead-letter/<eventId>/retry" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

**Resposta ao parceiro:**

> Olá [Nome],  
>  
> Recebemos o teu reporte sobre webhooks não entregues. Já identificámos o problema: o endpoint que tens configurado não está a responder às nossas tentativas de conexão.  
>  
> Podes verificar se:  
> 1. O URL do webhook está correto (deve ser `https://teu-dominio.com/webhook/arkhe`).  
> 2. O firewall está a permitir tráfego do IP `<IP_DO_SERVIDOR>` na porta 443.  
> 3. O certificado SSL está válido e aceite por browsers recentes.  
>  
> Assim que confirmares, reativamos a entrega dos eventos pendentes.  
>  
> Qualquer dúvida, estamos aqui.  
>  
> 📞 Equipa de Suporte Arkhe

---

### 2.2 "Assinatura HMAC inválida"

**Sintoma:** O parceiro recebe o webhook mas a verificação de assinatura falha. Logs mostram `SIGNATURE_MISMATCH` ou `WEBHOOK_SIGNATURE_INVALID`.

**Causas prováveis:**
1. Webhook secret configurado no Arkhe não corresponde ao que o parceiro está a usar
2. Timestamp do webhook está fora da janela de tolerância (300s por defeito)
3. O parceiro está a usar o corpo do pedido incorreto (ex.: com pretty-print)
4. O parceiro está a incluir caracteres extra (ex.: newline no final)

**Diagnóstico (L1):**

```bash
# 1. Verificar o segredo configurado para o parceiro
# (Endpoint de admin ou base de dados)

# 2. Usar o script de verificação para validar uma assinatura de exemplo
# O parceiro fornece: timestamp, signature, payload
cat > /tmp/payload.json << 'EOF'
{"type":"escrow.status.changed","data":{"escrowId":"<ID>","newStatus":"FUNDS_SECURED"}}
EOF

bash scripts/verify-webhook-signature.sh \
  "<WEBHOOK_SECRET>" \
  "<TIMESTAMP>" \
  "<SIGNATURE>" \
  /tmp/payload.json

# 3. Verificar a janela de tolerância
echo "Tolerância configurada: $(grep WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS .env | cut -d= -f2)s"
```

**Resolução:**

1. Confirmar o `WEBHOOK_SECRET` com o parceiro (nunca por email — usar Slack DM encriptado ou chamada).
2. Se o timestamp estiver expirado: verificar relógio do servidor do parceiro (deve estar sincronizado com NTP).
3. Se o payload estiver formatado incorretamente: mostrar o exemplo do script de verificação.

```bash
# Exemplo de geração de assinatura para comparação (lado Arkhe)
TIMESTAMP=$(date +%s)
PAYLOAD='{"type":"escrow.status.changed","data":{"escrowId":"abc"}}'
SIGNING_STRING="${TIMESTAMP}.${PAYLOAD}"
EXPECTED=$(printf '%s' "$SIGNING_STRING" | openssl dgst -sha256 -hmac "$SECRET" -hex | awk '{print $2}')
echo "Timestamp: $TIMESTAMP"
echo "Payload: $PAYLOAD"
echo "Esperado: v1=$EXPECTED"
```

**Resposta ao parceiro:**

> Olá [Nome],  
>  
> Obrigado pelo reporte. A verificação de assinatura HMAC está a falhar e já identificámos a causa.  
>  
> O webhook secret que tens configurado no teu sistema parece não corresponder ao que foi gerado para ti. Vamos verificar os nossos registos e confirmamos contigo por Slack DM.  
>  
> Entretanto, podes usar o script `verify-webhook-signature.sh` que está na documentação para validar as assinaturas localmente. O formato correto é:  
>  
> ```bash
> bash verify-webhook-signature.sh "<WEBHOOK_SECRET>" "<TIMESTAMP>" "<SIGNATURE>" payload.json
> ```  
>  
> O signing string é `<timestamp>.<body>` (sem newlines, sem espaços extra).  
>  
> Voltamos a ti em breve com o segredo correto.  
>  
> 📞 Equipa de Suporte Arkhe

---

### 2.3 "Escrow está preso num estado"

**Sintoma:** Um escrow do parceiro está em `PENDING_DEPOSIT`, `INSPECTION_WINDOW` ou `RELEASE_PENDING` há mais tempo do que o esperado e não transita.

**Causas prováveis:**
1. **PENDING_DEPOSIT:** O comprador ainda não depositou, ou o webhook do PSP não foi recebido.
2. **FUNDS_SECURED:** O período de inspeção ainda não expirou ou o worker de inspeção está desligado.
3. **INSPECTION_WINDOW:** O auto-release está desligado (intencionalmente no piloto) e o parceiro não pediu release manual.
4. **RELEASE_PENDING:** A instrução de pagamento ao vendedor está pendente, ou o webhook do PSP com confirmação não chegou.

**Diagnóstico (L1):**

```bash
# 1. Verificar estado do escrow
curl -s "http://localhost:3000/api/v1/escrows/<ESCROW_ID>" \
  -H "x-partner-id: <PARTNER_ID>" \
  -H "x-api-key: <API_KEY>" | jq '{status, version, funds_secured_at, released_at}'

# 2. Verificar payment instructions associadas
curl -s "http://localhost:3000/api/v1/escrows/<ESCROW_ID>/payment-instructions" \
  -H "x-partner-id: <PARTNER_ID>" \
  -H "x-api-key: <API_KEY>" | jq '.data[] | {type, status, provider_reference}'

# 3. Verificar se o worker relevante está ativo
curl -s -H "x-internal-api-key: $OPS_INTERNAL_API_KEY" \
  http://localhost:3000/api/v1/ops/health/ready | jq '.checks.workers'

# 4. Verificar logs do worker de inspeção
docker compose -f docker-compose.staging.yml logs app --tail=50 | grep -i "EscrowInspection\|escrow.*status\|auto.release"
```

**Resolução:**

| Estado Atual | Ação |
|-------------|------|
| `PENDING_DEPOSIT` | Verificar se o webhook de depósito foi enviado (ver logs do inbox). Se o sandbox PSP não processou, simular manualmente. |
| `FUNDS_SECURED` | Aguardar o fim do período de inspeção (configurável, ex.: 1h no staging) ou o parceiro pode pedir `mark-dispatched`. |
| `INSPECTION_WINDOW` | O parceiro deve chamar `POST /api/v1/escrows/:id/request-release` para iniciar a libertação. |
| `RELEASE_PENDING` | Verificar se o webhook do PSP com confirmação de pagamento foi recebido. Se falhou, reenviar. |

```bash
# Forçar transição manual (admin)
curl -s -X POST "http://localhost:3000/api/v1/escrows/<ESCROW_ID>/mark-dispatched" \
  -H "Content-Type: application/json" \
  -H "x-partner-id: <PARTNER_ID>" \
  -H "x-api-key: <API_KEY>"
```

**Resposta ao parceiro:**

> Olá [Nome],  
>  
> O escrow `[ID]` está em `[ESTADO]` e não avança. Já analisámos e aqui está o resumo:  
>  
> - **O que está a acontecer:** O escrow está à espera de `[CONDIÇÃO]`.  
> - **O que é preciso:** `[AÇÃO NECESSÁRIA, ex.: o comprador depositar o valor / chamares o endpoint de request-release]`.  
>  
> Se precisares de ajuda a executar o próximo passo, temos o guia completo em [quickstart.md](./quickstart.md).  
>  
> Se achares que já cumpriste todas as condições e o estado não mudou, avisa-nos para investigarmos mais a fundo.  
>  
> 📞 Equipa de Suporte Arkhe

---

### 2.4 "Rate limit excedido" (HTTP 429)

**Sintoma:** O parceiro recebe HTTP 429 nas respostas da API com a mensagem `Too Many Requests` ou `Rate limit exceeded`.

**Causas prováveis:**
1. O parceiro está a fazer pedidos acima do limite (100 requests/min no piloto).
2. Múltiplos serviços do parceiro a usar a mesma API key.
3. Loop acidental (ex.: webhook a chamar webhook).
4. Ataque DDoS ou tráfego anómalo.

**Diagnóstico (L1):**

```bash
# 1. Verificar métricas de rate limit
curl -s -H "x-internal-api-key: $OPS_INTERNAL_API_KEY" \
  http://localhost:3000/api/v1/ops/metrics 2>/dev/null | grep -i "rate_limit\|throttler\|429" | head-5

# 2. Verificar logs de rate limit no servidor
docker compose -f docker-compose.staging.yml logs app --tail=100 | grep -i "429\|rate.limit\|throttl"

# 3. Verificar contagem de pedidos do parceiro no período
# (Query SQL aproximada — agrupar por partner_id)
sudo -u postgres psql -d arkhe_core -c "
  SELECT DATE_TRUNC('hour', created_at) AS hora, COUNT(*) AS pedidos
  FROM audit_log
  WHERE partner_id = '<PARTNER_ID>'
    AND created_at > NOW() - INTERVAL '2 hours'
  GROUP BY hora
  ORDER BY hora DESC;
" 2>/dev/null || echo "Audit log não disponível — verificar métricas alternativas"
```

**Resolução:**

1. Confirmar com o parceiro quantos pedidos está a fazer e em que padrão.
2. Se for tráfego legítimo acima do limite do piloto (100 req/min), ajustar temporariamente.
3. Se for um loop, ajudar o parceiro a identificar a causa (ex.: webhook rec-ursivo).
4. Se for suspeito (tráfego anómalo), escalar para L3 (segurança).

```bash
# Ajustar rate limit do parceiro (temporário)
# Editar PARTNER_RATE_LIMIT_MAX_REQUESTS no .env e reiniciar o app
sed -i "s/PARTNER_RATE_LIMIT_MAX_REQUESTS=.*/PARTNER_RATE_LIMIT_MAX_REQUESTS=200/" .env
docker compose -f docker-compose.staging.yml restart app
```

**Resposta ao parceiro:**

> Olá [Nome],  
>  
> Reparámos que estás a receber HTTP 429 (rate limit excedido). O limite atual do piloto é de 100 pedidos por minuto.  
>  
> **Sugestões:**  
> 1. Se tens múltiplos serviços a usar a mesma API key, cada um deve ter a sua própria key.  
> 2. Podes fazer batching de pedidos sempre que possível.  
> 3. Para leituras, considera usar cache no teu lado.  
>  
> Se precisares de aumentar o limite temporariamente para testes, avisa-nos — podemos ajustar.  
>  
> 📞 Equipa de Suporte Arkhe

---

### 2.5 "API key não funciona" / "401 Unauthorized"

**Sintoma:** O parceiro reporta que todas as chamadas à API retornam HTTP 401.

**Causas prováveis:**
1. API key foi revogada ou expirou.
2. Headers `x-partner-id` ou `x-api-key` incorretos.
3. IP do parceiro não está na allowlist.
4. API key foi gerada mas nunca foi ativada (erro de onboarding).
5. O parceiro está a usar a wrong API key (ex.: confundiu com outra).

**Diagnóstico (L1):**

```bash
# 1. Verificar se a API key existe e está ativa
# (Endpoint de admin — listar keys do parceiro)
curl -s "http://localhost:3000/api/v1/admin/partners/<PARTNER_ID>/api-keys" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data[] | {id, name, active, expiresAt}'

# 2. Verificar logs de autenticação
docker compose -f docker-compose.staging.yml logs app --tail=50 | grep -i "401\|UNAUTHORIZED\|api.key\|invalid.*key"

# 3. Verificar allowlist do parceiro
curl -s "http://localhost:3000/api/v1/admin/partners/<PARTNER_ID>" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '{allowlist}'

# 4. Testar a API key manualmente
curl -v "http://localhost:3000/api/v1/escrows" \
  -H "x-partner-id: <PARTNER_ID>" \
  -H "x-api-key: <API_KEY_DO_PARCEIRO>" 2>&1 | grep -E "< HTTP/|< x-request-id"
```

**Resolução:**

1. Se a key foi revogada: gerar nova key e entregar ao parceiro por canal seguro.
2. Se o IP não está na allowlist: adicionar o IP do parceiro (`curl -X PATCH ...`).
3. Se o formato dos headers está errado: confirmar que são `x-partner-id` (UUID) e `x-api-key` (formato `arkhe_live_...`).

```bash
# Gerar nova API key (se necessário)
curl -s -X POST "http://localhost:3000/api/v1/admin/partners/<PARTNER_ID>/api-keys" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "name": "Chave de integração (renovada)",
    "scopes": ["escrows:create", "escrows:read", "escrow:write", "webhooks:receive"],
    "expiresAt": null
  }' | jq '{apiKey}'
```

**Resposta ao parceiro:**

> Olá [Nome],  
>  
> O erro 401 indica que a autenticação está a falhar. Podes verificar o seguinte:  
>  
> 1. **Header `x-partner-id`** — deve ser exatamente o UUID que te fornecemos.  
> 2. **Header `x-api-key`** — deve começar por `arkhe_live_...`.  
> 3. **O teu IP atual** — confirma-nos o IP para verificarmos se está na lista de permitidos.  
>  
> Se os headers estiverem corretos e o problema persistir, pode ser necessário gerar uma nova API key. Diz-nos se quiseres seguir por aí.  
>  
> 📞 Equipa de Suporte Arkhe

---

### 2.6 "Erro 500 inesperado"

**Sintoma:** O parceiro reporta Internal Server Error (HTTP 500) em chamadas à API. O erro é intermitente ou consistente.

**Causas prováveis:**
1. Bug na lógica de negócio (ex.: validação que falha silenciosamente).
2. Problema de conexão à base de dados (ex.: pool esgotada, migração pendente).
3. Problema de conexão ao Redis (ex.: rate limiting fora de serviço).
4. Payload enviado pelo parceiro em formato inesperado (ex.: campo obrigatório em falta).
5. Recurso externo indisponível (ex.: webhook provider timeout).

**Diagnóstico (L1 -> L2):**

```bash
# 1. Obter o request ID do erro (o parceiro deve enviar o x-request-id)
REQUEST_ID="<x-request-id-do-erro>"

# 2. Procurar o erro nos logs com o request ID
docker compose -f docker-compose.staging.yml logs app --tail=200 | grep "$REQUEST_ID"

# 3. Verificar se o erro está associado a timeout de base de dados
docker compose -f docker-compose.staging.yml logs app --tail=100 | grep -i "timeout\|pool\|connection.*refused"

# 4. Verificar estado do Redis
redis-cli ping

# 5. Verificar se há migrações pendentes
npx prisma migrate status

# 6. Verificar health check detalhado
curl -s -H "x-internal-api-key: $OPS_INTERNAL_API_KEY" \
  http://localhost:3000/api/v1/ops/health/ready | jq .
```

**Resolução (L2/L3):**

1. Se for um bug: reproduzir localmente, corrigir em branch separada, fazer deploy após testes.
2. Se for problema de base de dados: verificar pool size, reiniciar conexões, escalar recursos.
3. Se for problema de payload: identificar o campo problemático e informar o parceiro.
4. Se for recurso externo: verificar conectividade e timeout configurado.

```bash
# Aumentar pool de conexões (temporário)
# Editar DATABASE_URL no .env com connection_limit=20
export DATABASE_URL="postgresql://arkhe:arkhe@localhost:5432/arkhe_core?schema=public&connection_limit=20"
docker compose -f docker-compose.staging.yml restart app
```

**Resposta ao parceiro:**

> Olá [Nome],  
>  
> Recebemos o teu reporte de erro 500. Pedimos desculpa pelo incómodo. A nossa equipa de engenharia já está a analisar.  
>  
> Para nos ajudar a resolver mais rápido, podes enviar:  
> 1. O `x-request-id` que aparece no header da resposta com erro.  
> 2. O payload exato que estavas a enviar (remove dados sensíveis).  
> 3. O timestamp da chamada.  
>  
> Assim que tivermos novidades, voltamos a contactar-te.  
>  
> 📞 Equipa de Suporte Arkhe

---

### 2.7 "O ambiente está lento" (degradação de performance)

**Sintoma:** O parceiro reporta que os pedidos estão a demorar mais do que o normal. Latência > 2s em operações normais.

**Causas prováveis:**
1. Pico de tráfego no servidor staging (outro processo ou workload).
2. Rate limiting do Redis a causar throttling.
3. Consultas lentas na base de dados (falta de índices).
4. Worker backlog (outbox ou inbox congestionados).
5. Recurso limitado (CPU/memória do servidor).

**Diagnóstico (L1):**

```bash
# 1. Verificar carga do servidor
top -bn1 | head -10
free -h
df -h

# 2. Verificar latência da base de dados
sudo -u postgres psql -d arkhe_core -c "SELECT count(*) FROM pg_stat_activity WHERE state = 'active';"
sudo -u postgres psql -d arkhe_core -c "SELECT query, state, wait_event FROM pg_stat_activity WHERE state != 'idle' ORDER BY query_start DESC LIMIT 10;"

# 3. Verificar backlog de workers
curl -s -H "x-internal-api-key: $OPS_INTERNAL_API_KEY" \
  http://localhost:3000/api/v1/ops/health/ready | jq '.checks.workers'

# 4. Verificar latência do Redis
redis-cli --latency -h localhost -p 6379 | head -3
```

**Resolução:**

1. Se o servidor está com pouca memória: reiniciar serviços não essenciais, aumentar swap.
2. Se Redis está lento: verificar `maxmemory` e `maxmemory-policy` config.
3. Se a base de dados está congestionada: verificar queries lentas, adicionar índices.
4. Se o backlog está a crescer: aumentar concorrência dos workers.

**Resposta ao parceiro:**

> Olá [Nome],  
>  
> Notámos alguma lentidão no ambiente e já estamos a investigar. Parece estar relacionado com `[CAUSA]`.  
>  
> Estimamos que a performance normalize dentro de `[TEMPO ESTIMADO]`. Entretanto, se houver alguma operação urgente, avisa-nos que podemos dar prioridade.  
>  
> Pedimos desculpa pelo inconveniente.  
>  
> 📞 Equipa de Suporte Arkhe

---

### 2.8 "O escrow foi criado mas não aparece na listagem"

**Sintoma:** O parceiro criou um escrow (HTTP 201) mas ao listar os escrows, ele não aparece.

**Causas prováveis:**
1. O parceiro está a usar um `PARTNER_ID` diferente no header do que o usado na criação.
2. O escrow foi criado com `Idempotency-Key` duplicada (recebeu o mesmo escrow já existente).
3. O escrow foi criado com `id` específico (se a API permite) que colide.
4. Filtro de paginação ou status na listagem.

**Diagnóstico (L1):**

```bash
# 1. Verificar se o escrow existe na base de dados
psql -d arkhe_core -c "
  SELECT id, status, external_reference, partner_id, created_at
  FROM escrow_transactions
  WHERE external_reference = '<EXTERNAL_REF>'
     OR id = '<ESCROW_ID>';
"

# 2. Verificar o partner_id do escrow (pode ser diferente do esperado)
psql -d arkhe_core -c "
  SELECT id, partner_id, external_reference
  FROM escrow_transactions
  WHERE id = '<ESCROW_ID>';
"

# 3. Testar a listagem com paginação grande
curl -s "http://localhost:3000/api/v1/escrows?limit=100&status=" \
  -H "x-partner-id: <PARTNER_ID>" \
  -H "x-api-key: <API_KEY>" | jq '.data | length'
```

**Resolução:**

1. Se o partner_id está incorreto: o escrow pode ter sido criado com outro header. Não há como migrar — criar novo com o partner_id correto.
2. Se foi idempotência: informar o parceiro do escrow original que foi retornado.
3. Se o filtro está a escondê-lo: explicar os filtros de listagem disponíveis.

**Resposta ao parceiro:**

> Olá [Nome],  
>  
> O escrow que criaste existe — encontrámo-lo na base de dados. O problema é que ele foi criado com um `x-partner-id` diferente do que estás a usar para listar.  
>  
> Podes confirmar se o header `x-partner-id` que usaste na criação é exatamente o mesmo que usas na listagem? Deve ser o UUID que te fornecemos (`<PARTNER_ID>`).  
>  
> Se usaste um header diferente sem querer, o melhor é criares o escrow novamente com o header correto.  
>  
> 📞 Equipa de Suporte Arkhe

---

## 3. Procedimentos de Escalação

### 3.1 Níveis de Suporte

```
┌─────────────────────────────────────────────────────────────────┐
│  PARCEIRO → REPORTE                                             │
└──────────────┬──────────────────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────────────┐
│  NÍVEL 1 (Suporte)                                              │
│  Problemas de configuração, credenciais, documentação           │
│  Resposta: < 4h (crítico) / < 24h (normal)                     │
│  SLA de resolução: 1 dia útil                                   │
└──────────────┬──────────────────────────────────────────────────┘
               │ (se não resolvido em 1 tentativa)
               ▼
┌─────────────────────────────────────────────────────────────────┐
│  NÍVEL 2 (Engenharia)                                           │
│  Bugs, lógica de negócio, degradação de performance             │
│  Resposta: < 8h úteis                                           │
│  SLA de resolução: 3 dias úteis                                 │
└──────────────┬──────────────────────────────────────────────────┘
               │ (se urgente ou arquitetural)
               ▼
┌─────────────────────────────────────────────────────────────────┐
│  NÍVEL 3 (Arquitetura)                                          │
│  Segurança, perda de dados, falha de infraestrutura             │
│  Resposta: < 2h (24/7)                                          │
│  SLA de resolução: 1 dia útil (ou rollback imediato)            │
└─────────────────────────────────────────────────────────────────┘
```

### 3.2 Quando Escalar

**Para Nível 2 (Engenharia), escalar quando:**

- O diagnóstico L1 não identifica a causa após 30 minutos de investigação.
- O erro é um bug consistente (reproduzível com os mesmos passos).
- A latência média da API excede 2s por mais de 15 minutos.
- O backlog do outbox excede 1000 eventos para um parceiro.
- O health check `ready` falha por mais de 5 minutos.

**Para Nível 3 (Arquitetura), escalar imediatamente quando:**

- Há suspeita de fuga de dados ou violação de segurança.
- Perda de dados confirmada (escrows, audit log, ledger).
- Falha total do serviço (app não responde, base de dados inacessível).
- Suspeita de adulteração do ledger hash chain.
- Qualquer incidente com impacto financeiro real.

### 3.3 Informação a Incluir no Ticket de Escalação

Para escalar eficientemente, o ticket DEVE incluir:

```
**Ticket de Escalação — Arkhe Piloto**

**Nível:** [L2 / L3]
**Prioridade:** [Baixa / Média / Alta / Crítica]
**Reportado por:** [Nome do parceiro]

### Contexto
- Partner ID: <ID>
- Escrow ID (se aplicável): <ID>
- Timestamp do incidente: <DATA_HORA>
- Request ID: <x-request-id>

### Descrição do Problema
[O que aconteceu, o que era esperado, impacto no parceiro]

### Passos para Reproduzir
1. 
2. 
3. 

### Diagnóstico já Realizado
- Logs analisados: [sim/não — trecho relevante]
- Health check: [ok/falha — output]
- DB queries: [resultados]
- Scripts de diagnóstico executados: [quais, resultados]

### Hipóteses
[O que achamos que pode ser]

### Contacto do Parceiro
- Email: <email>
- Slack: <handle>
- Preferência de contacto: [email/Slack/telefone]
```

### 3.4 Contactos de Escalação

| Nível | Contacto | Meio | SLA |
|-------|----------|------|-----|
| L1 — Suporte | `partners@arkhe.co.ao` | Email / Slack | < 4h crítico, < 24h normal |
| L2 — Engenharia | `#arkhe-eng` no Slack + email | Slack (imediato) + email (formal) | < 8h úteis |
| L3 — Arquitetura | Plantão (contacto fornecido) | Telefone + Slack | < 2h (24/7) |

---

## 4. Modelos de Resposta

### 4.1 Resposta Inicial (confirmação de receção)

**Usar quando:** O parceiro envia um pedido de suporte pela primeira vez.

> **Assunto:** `[ARKHE-PILOTO-{ID}] Recebemos o teu pedido — {assunto resumido}`
>
> Olá {Nome do Parceiro},
>
> Recebemos o teu pedido e estamos a analisar.
>
> **Número do ticket:** ARKHE-PILOTO-{ID}
> **Problema reportado:** {descrição resumida}
> **Tempo estimado de resposta:** {tempo}
>
> Entretanto, se houver mais informação que possas acrescentar (request IDs, screenshots, payloads), envia para este email que anexamos ao ticket.
>
> Estamos a trabalhar nisto e voltamos a contactar-te em breve.
>
> 📞 Equipa de Suporte Arkhe

---

### 4.2 Problema Resolvido

**Usar quando:** O problema foi diagnosticado e resolvido.

> **Assunto:** `[ARKHE-PILOTO-{ID}] Problema resolvido — {assunto}`
>
> Olá {Nome do Parceiro},
>
> O problema que reportaste foi resolvido.
>
> **O que aconteceu:** {explicação técnica simples, sem jargão}
> **O que fizemos:** {ações corretivas tomadas}
> **Como evitar no futuro:** {recomendações}
>
> Se voltares a ter o mesmo problema ou algo relacionado, responde a este email ou fala connosco no Slack.
>
> 📞 Equipa de Suporte Arkhe

---

### 4.3 Escalação Necessária

**Usar quando:** O problema precisa de ser escalado para L2 ou L3.

> **Assunto:** `[ARKHE-PILOTO-{ID}] Problema escalado para engenharia — {assunto}`
>
> Olá {Nome do Parceiro},
>
> O problema que reportaste requer uma análise mais aprofundada da nossa equipa de engenharia. Já escalámos o ticket com toda a informação que recolhemos.
>
> **O que esperar:**
> - A equipa de engenharia vai contactar-te diretamente em {tempo estimado}.
> - Entretanto, se houver mais detalhes que possam ajudar (passos para reproduzir, logs adicionais), envia-nos por favor.
>
> Pedimos desculpa pelo inconveniente e estamos a trabalhar para resolver o mais rápido possível.
>
> 📞 Equipa de Suporte Arkhe

---

### 4.4 Pedido de Informação Adicional

**Usar quando:** Precisamos de mais detalhes do parceiro para continuar o diagnóstico.

> **Assunto:** `[ARKHE-PILOTO-{ID}] Precisamos de mais informação — {assunto}`
>
> Olá {Nome do Parceiro},
>
> Estamos a analisar o problema mas precisamos de mais alguns detalhes para continuar:
>
> 1. Podes enviar o `x-request-id` que aparece no header da resposta?
> 2. A que horas aconteceu exatamente?
> 3. É intermitente ou acontece sempre que fazes {ação}?
>
> Assim que tivermos esta informação, conseguimos avançar mais rápido.
>
> Obrigado pela paciência!
>
> 📞 Equipa de Suporte Arkhe

---

### 4.5 Follow-up Semanal (Check-in)

**Usar:** Ao final de cada semana do piloto, enviar um check-in informal.

> **Assunto:** `[Arkhe Piloto] Check-in Semanal — {semana X}`
>
> Olá {Nome do Parceiro},
>
> Mais uma semana de piloto! Queríamos saber como está a ser a experiência.
>
> **Algumas perguntas rápidas:**
> 1. Estás a conseguir fazer tudo o que precisas com a API?
> 2. Houve algum problema que não reportaste?
> 3. Tens sugestões de melhoria para a documentação?
> 4. Numa escala de 0-10, qual a probabilidade de recomendar o Arkhe a outros parceiros?
>
> O teu feedback é essencial para melhorarmos o produto antes do lançamento oficial.
>
> 📞 Equipa de Suporte Arkhe

---

### 4.6 Encerramento do Piloto

**Usar:** Quando o período de piloto termina.

> **Assunto:** `[Arkhe Piloto] Fim do período de piloto — próximos passos`
>
> Olá {Nome do Parceiro},
>
> O período de piloto está a chegar ao fim. Queremos agradecer-te por fazeres parte desta fase!
>
> **Resumo do piloto:**
> - Escrows criados: {número}
> - Pedidos de suporte: {número}
> - Tempo médio de resposta: {tempo}
>
> **Próximos passos:**
> 1. Vamos agendar uma reunião de retrospetiva para discutir a experiência.
> 2. Os escrows de exemplo serão removidos do ambiente de staging.
> 3. Se quiserem avançar para produção, temos um plano de migração.
>
> Estamos disponíveis para qualquer questão.
>
> 📞 Equipa de Suporte Arkhe

---

## 5. Métricas de Acompanhamento do Piloto

### 5.1 Métricas a Recolher Semanalmente

| Métrica | Onde Obter | Frequência | Alvo |
|---------|-----------|------------|------|
| **Nº de escrows criados** | API `/api/v1/escrows` (count) + DB | Semanal | > 10/semana |
| **Taxa de sucesso de transições** | DB — escrows que chegam a RELEASED sem intervenção manual | Semanal | > 70% |
| **Webhooks entregues vs falhados** | Outbox events DB | Semanal | > 95% entregues |
| **Nº de pedidos de suporte (por tipo)** | Tickets de suporte | Semanal | < 5/semana (total) |
| **Tempo médio de resolução** | Tickets de suporte (timestamps) | Semanal | < 8h |
| **Tempo médio de primeira resposta** | Tickets de suporte | Semanal | < 2h |
| **NPS (Net Promoter Score)** | Resposta ao check-in semanal | Semanal | > 7 |
| **Latência média da API** | Metrics endpoint | Contínuo | < 500ms |
| **Uptime do ambiente** | Health checks | Contínuo | > 99.5% |
| **Nº de incidentes (severidade alta)** | Tickets L2/L3 | Semanal | 0 |

### 5.2 Dashboard de Acompanhamento

Sugere-se a criação de um dashboard partilhado (ex.: Google Sheets ou Notion) com:

```
┌─────────────────────────────────────────────────────────────────────┐
│  ARKHE PILOTO — DASHBOARD DE ACOMPANHAMENTO                        │
│  Parceiro: [Nome]  |  Semana: [X]  |  Data: [YYYY-MM-DD]           │
├─────────────────────────────────────────────────────────────────────┤
│  Métrica                  |  Esta Semana  |  Semana Anterior  |  Δ  │
│───────────────────────────|---------------|-------------------|-----│
│  Escrows criados          |       12      |         8         │  +4 │
│  Taxa de sucesso          |      83%      |        75%        │  +8 │
│  Webhooks entregues       |     100%      |        96%        │  +4 │
│  Pedidos de suporte       |        3      |         5         │  -2 │
│  Tempo médio de resolução |     4.2h      |       6.1h        │ -1.9│
│  NPS                       |        8      |         7         │  +1 │
│  Uptime                   |    100.0%     |       99.8%       │ +0.2│
└─────────────────────────────────────────────────────────────────────┘
```

### 5.3 Registo de Incidentes

Manter um registo simples de cada incidente durante o piloto:

```csv
ID,Data,Parceiro,Problema,Categoria,Nível,Resolução,Tempo Resolução,Notas
1,2026-07-01,Piloto,"Webhook não entregue",Configuração,L1,"URL corrigido",1.5h,"Parceiro mudou URL sem avisar"
2,2026-07-03,Piloto,"HTTP 500 ao criar escrow",Bug,L2,"Payload sem campo obrigatório - erro melhorado",4h,"Bug fix em PR #42"
```

### 5.4 Critérios de Sucesso do Piloto

O piloto é considerado bem-sucedido quando:

1. **Funcional:** O parceiro consegue criar, consultar e transitar escrows de forma autónoma, sem intervenção da equipa Arkhe.
2. **Confiável:** O serviço mantém uptime > 99.5% durante o período do piloto.
3. **Usável:** O parceiro dá NPS > 7 no check-in da última semana.
4. **Documentado:** A documentação cobre > 90% das dúvidas do parceiro (sem precisar de contactar suporte).
5. **Sustentável:** Menos de 5 tickets de suporte por semana na última quinzena.
6. **Seguro:** Zero incidentes de segurança durante o piloto.

### 5.5 Quando Parar o Piloto (Triggers de Interrupção)

O piloto deve ser interrompido ou suspenso se:

- **Incidente de segurança confirmado** (fuga de dados, acesso não autorizado).
- **Perda de dados** de escrows ou ledger.
- **Downtime superior a 2 horas consecutivas** sem recuperação.
- **Três incidentes críticos (L3) na mesma semana.**
- O parceiro solicitar a suspensão.

Nestes casos, ativar o procedimento de emergência no runbook operacional (Secção 8) e comunicar ao parceiro com transparência.

---

## 6. Anexos

### 6.1 Checklist de Diagnóstico Rápido (para L1)

Antes de escalar, confirmar estes 5 passos:

- [ ] 1. O servidor responde a `GET /api/v1/ops/health/live`? (liveness)
- [ ] 2. O health check `ready` passa `GET /api/v1/ops/health/ready`?
- [ ] 3. Os headers do parceiro (`x-partner-id`, `x-api-key`) estão no formato correto?
- [ ] 4. O parceiro enviou o `x-request-id` do pedido com erro?
- [ ] 5. Já verificaste se há erro nos logs do docker?

### 6.2 Comandos Úteis (Referência Rápida)

```bash
# Logs do servidor (últimos 100, filtrados)
docker compose -f docker-compose.staging.yml logs app --tail=100

# Logs com filtro de partner_id
docker compose -f docker-compose.staging.yml logs app | grep "<PARTNER_ID>" | tail -30

# Logs com filtro de erro
docker compose -f docker-compose.staging.yml logs app | grep -i "error\|exception\|fatal" | tail -20

# Health check rápido
curl -s http://localhost:3000/api/v1/ops/health/live

# Readiness check
curl -s -H "x-internal-api-key: $OPS_INTERNAL_API_KEY" \
  http://localhost:3000/api/v1/ops/health/ready | jq .

# Verificar workers ativos
grep "WORKER_ENABLED" .env | grep true

# Verificar estado do partner
curl -s "http://localhost:3000/api/v1/admin/partners/<PARTNER_ID>" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '{status, allowlist, requestSignatureRequired}'

# Listar API keys do parceiro
curl -s "http://localhost:3000/api/v1/admin/partners/<PARTNER_ID>/api-keys" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data[] | {id, active, createdAt, expiresAt}'
```

### 6.3 Glossário

| Termo | Definição |
|-------|-----------|
| **Outbox** | Tabela/tópico onde são registados eventos a enviar para o webhook do parceiro |
| **Dead Letter** | Evento que excedeu o número máximo de tentativas de entrega |
| **Inbox** | Tabela onde são registados eventos recebidos de provedores (ex.: PSP) |
| **Payment Instruction** | Instrução de pagamento gerada pelo Arkhe (depósito, libertação, reembolso) |
| **Ledger** | Livro-razão imutável com hash chain que regista todas as operações |
| **Sandbox PSP** | Provedor de pagamentos simulado para testes |
| **WAT** | West Africa Time (UTC+1) — fuso horário de Angola |
| **HMAC** | Hash-based Message Authentication Code — usado para assinar webhooks |
| **NPS** | Net Promoter Score — métrica de satisfação (0-10) |
