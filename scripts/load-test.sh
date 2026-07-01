#!/usr/bin/env bash
# =============================================================================
# Arkhe Core — Teste de Carga Preliminar (Sprint 2)
# =============================================================================
# Executa 6 cenarios progressivos usando autocannon e gera relatorio consolidado.
#
# Uso:
#   ./scripts/load-test.sh <BASE_URL> <API_KEY> [<PARTNER_ID>] [<WEBHOOK_SECRET>]
#   ./scripts/load-test.sh --scenario <N> <BASE_URL> <API_KEY> [<PARTNER_ID>] [<WEBHOOK_SECRET>]
#
# Variaveis de ambiente:
#   DURATION               Duracao personalizada por cenario (segundos)
#   CONNECTIONS             Conexoes simultaneas (override global)
#   OPS_INTERNAL_API_KEY    Chave para endpoints de operacoes internas
#   SANDBOX_PARTNER_ID      Partner ID usado nos webhooks do sandbox
# =============================================================================

set -euo pipefail

# ── Cores ────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

# ── Globais ──────────────────────────────────────────────────────────
BASE_URL="http://localhost:3000"
API_KEY=""
PARTNER_ID=""
WEBHOOK_SECRET=""
OPS_KEY="${OPS_INTERNAL_API_KEY:-}"
SANDBOX_PID="${SANDBOX_PARTNER_ID:-}"
DURATION_OVERRIDE="${DURATION:-}"
CONN_OVERRIDE="${CONNECTIONS:-}"
SCENARIO_FILTER=""
TIMESTAMP=""
RESULTS_DIR=""
ESCROW_IDS_FILE=""

# ── Parse args ───────────────────────────────────────────────────────
parse_args() {
  local positional=()
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --scenario)
        SCENARIO_FILTER="$2"; shift 2 ;;
      *)
        positional+=("$1"); shift ;;
    esac
  done

  [[ ${#positional[@]} -ge 1 ]] && BASE_URL="${positional[0]}"
  [[ ${#positional[@]} -ge 2 ]] && API_KEY="${positional[1]}"
  [[ ${#positional[@]} -ge 3 ]] && PARTNER_ID="${positional[2]}"
  [[ ${#positional[@]} -ge 4 ]] && WEBHOOK_SECRET="${positional[3]}"
}

parse_args "$@"
BASE_URL="${BASE_URL%/}"
TIMESTAMP=$(date -u +%Y%m%dT%H%M%SZ)
RESULTS_DIR="load-test-results/${TIMESTAMP}"
ESCROW_IDS_FILE="${RESULTS_DIR}/escrow_ids.txt"
mkdir -p "$RESULTS_DIR"

# ── Helpers ──────────────────────────────────────────────────────────
log_info()  { echo -e "${CYAN}[INFO]${NC}  $*"; }
log_ok()    { echo -e "${GREEN}[OK]${NC}    $*"; }
log_warn()  { echo -e "${YELLOW}[WARN]${NC}  $*"; }
log_error() { echo -e "${RED}[ERROR]${NC} $*"; }
log_header() { echo ""; echo -e "${BOLD}━━━ $* ━━━${NC}"; echo ""; }

# Avalia codigo JS via node --input-type=module.
# Argumentos extra sao passados via -- e ficam disponiveis em process.argv[1..N].
node_eval() {
  local code="$1"; shift
  node --input-type=module -e "$code" -- "$@"
}

generate_uuid() {
  cat /proc/sys/kernel/random/uuid 2>/dev/null \
    || node_eval "import crypto from 'crypto'; console.log(crypto.randomUUID());"
}

# HMAC-SHA256 hex. Usa openssl se disponivel; fallback para node.
hmac_sha256_hex() {
  local secret="$1" payload="$2"
  if command -v openssl &>/dev/null; then
    echo -n "$payload" | openssl dgst -sha256 -hmac "$secret" -hex 2>/dev/null | awk '{print $2}'
  else
    node_eval "
      import crypto from 'crypto';
      console.log(crypto.createHmac('sha256', process.argv[1]).update(process.argv[2]).digest('hex'));
    " "$secret" "$payload"
  fi
}

# ── Runner ───────────────────────────────────────────────────────────
run_autocannon() {
  local title="$1" method="$2" url="$3" duration="$4" connections="$5"
  shift 5
  local extra_args=("$@")
  local json_file="${RESULTS_DIR}/${title}.json"

  log_info "A correr: ${title} (${connections} conn, ${duration}s)"

  npx autocannon \
    -m "$method" \
    -c "$connections" \
    -d "$duration" \
    -j \
    "${extra_args[@]}" \
    "$url" > "$json_file" 2>/dev/null || true

  echo "$json_file"
}

run_autocannon_har() {
  local title="$1" har_file="$2" url="$3" duration="$4" connections="$5"
  shift 5
  local extra_args=("$@")
  local json_file="${RESULTS_DIR}/${title}.json"

  log_info "A correr: ${title} (${connections} conn, ${duration}s, HAR)"

  npx autocannon \
    -c "$connections" \
    -d "$duration" \
    -j \
    --har "$har_file" \
    "${extra_args[@]}" \
    "$url" > "$json_file" 2>/dev/null || true

  echo "$json_file"
}

# Extrai metricas do resultado JSON do autocannon (ultima linha = resumo).
parse_autocannon_result() {
  local json_file="$1"
  node_eval '
    import { readFileSync } from "fs";
    const raw = readFileSync(process.argv[1], "utf8");
    const lines = raw.trim().split("\n");
    const lastLine = lines[lines.length - 1];
    let summary = null;
    try { summary = JSON.parse(lastLine); } catch { console.log("ERROR_PARSE"); process.exit(0); }
    const avg   = summary.latency  ? summary.latency.average   : null;
    const p95   = summary.latency  ? summary.latency.p95       : null;
    const p99   = summary.latency  ? summary.latency.p99       : null;
    const reqSec = summary.requests ? summary.requests.average : null;
    const totalReqs = summary.requests ? summary.requests.total : 0;
    const errors = (summary.errors || 0) + (summary.timeouts || 0) + (summary.non2xx || 0);
    const totalSent = totalReqs || 1;
    const errorRate = ((errors / totalSent) * 100).toFixed(2);
    console.log(JSON.stringify({
      avg: avg !== null ? avg.toFixed(1) : "N/A",
      p95: p95 !== null ? p95.toFixed(1) : "N/A",
      p99: p99 !== null ? p99.toFixed(1) : "N/A",
      reqSec: reqSec !== null ? reqSec.toFixed(1) : "N/A",
      totalReqs: totalReqs || 0,
      errors: errors,
      errorRate: errorRate,
    }));
  ' "$json_file"
}

backlog_count() {
  if [[ -z "${OPS_KEY:-}" ]]; then echo "N/A"; return; fi
  local val
  val=$(curl -s -H "x-internal-api-key: ${OPS_KEY}" \
    "${BASE_URL}/api/v1/ops/metrics" 2>/dev/null \
    | grep 'outbox_backlog' | head -1 | awk '{print $2}' || echo "")
  echo "${val:-N/A}"
}

# ── Geradores HAR ────────────────────────────────────────────────────
# Cada gerador escreve um ficheiro HAR que o autocannon cicla.

gen_har_create() {
  local count="$1" out="$2"
  node_eval "
    import crypto from 'crypto';
    import { writeFileSync } from 'fs';
    const baseUrl   = '${BASE_URL}';
    const partnerId = '${PARTNER_ID}';
    const apiKey    = '${API_KEY}';
    const count     = ${count};

    const buyers  = ['buyer_alpha','buyer_beta','buyer_gamma','buyer_delta','buyer_epsilon','buyer_zeta','buyer_eta','buyer_theta','buyer_iota','buyer_kappa'];
    const sellers = ['seller_one','seller_two','seller_three','seller_four','seller_five'];
    const amounts = ['1000000','2500000','5000000','7500000','10000000','15000000','25000000','50000000'];
    const curs    = ['AOA','EUR','USD'];
    const entries = [];
    for (let i = 0; i < count; i++) {
      const body = JSON.stringify({
        amountMinor: amounts[i % amounts.length],
        currency: curs[i % curs.length],
        buyerReference: buyers[i % buyers.length] + '_' + i,
        sellerReference: sellers[i % sellers.length] + '_' + i,
        description: 'Load test escrow #' + i,
        externalReference: 'loadtest_' + crypto.randomUUID().slice(0,8),
        metadata: { source:'load_test', iteration: i },
      });
      entries.push({ request: {
        method: 'POST',
        url: baseUrl + '/api/v1/escrows',
        headers: [
          { name:'Content-Type', value:'application/json' },
          { name:'x-partner-id', value: partnerId },
          { name:'x-api-key', value: apiKey },
          { name:'Idempotency-Key', value: crypto.randomUUID() },
        ],
        postData: { text: body, mimeType:'application/json' },
      }});
    }
    writeFileSync('${out}', JSON.stringify({ log: { entries } }));
  "
}

gen_har_webhook() {
  local count="$1" out="$2"
  local ws="${WEBHOOK_SECRET:-0000000000000000000000000000000000000000000000000000000000000000}"
  local spid="${SANDBOX_PID:-${PARTNER_ID}}"

  node_eval "
    import crypto from 'crypto';
    import { writeFileSync } from 'fs';
    const baseUrl   = '${BASE_URL}';
    const webhookSecret = '${ws}';
    const partnerId = '${spid}';
    const count     = ${count};

    const entries = [];
    for (let i = 0; i < count; i++) {
      const eventId  = 'loadtest_evt_' + crypto.randomUUID();
      const txId     = crypto.randomUUID();
      const piId     = crypto.randomUUID();
      const tsRaw    = String(Math.floor(Date.now() / 1000));
      const bodyObj = {
        providerEventId: eventId,
        providerCode: 'SANDBOX_PSP',
        partnerId: partnerId,
        eventType: 'payment.deposit.confirmed',
        transactionId: txId,
        paymentInstructionId: piId,
        instructionType: 'DEPOSIT',
        instructionStatus: 'SUCCEEDED',
        providerReference: 'executor_ref_' + eventId.slice(0,8),
        amountMinor: '5000000',
        currency: 'AOA',
        occurredAt: new Date().toISOString(),
        reason: 'Load test synthetic deposit',
        metadata: { source:'load_test' },
      };
      const bodyStr = JSON.stringify(bodyObj);
      const sigHex = crypto.createHmac('sha256', webhookSecret)
        .update(tsRaw + '.' + bodyStr).digest('hex');

      entries.push({ request: {
        method: 'POST',
        url: baseUrl + '/api/v1/webhooks/providers/sandbox',
        headers: [
          { name:'Content-Type', value:'application/json' },
          { name:'x-partner-id', value: partnerId },
          { name:'x-provider-event-id', value: eventId },
          { name:'x-provider-signature', value: 'v1=' + sigHex },
          { name:'x-provider-timestamp', value: tsRaw },
        ],
        postData: { text: bodyStr, mimeType:'application/json' },
      }});
    }
    writeFileSync('${out}', JSON.stringify({ log: { entries } }));
  "
}

gen_har_transition() {
  local count="$1" out="$2"
  local escrow_ids_file="${3:-/dev/null}"

  node_eval "
    import crypto from 'crypto';
    import { writeFileSync, readFileSync, existsSync } from 'fs';
    const baseUrl   = '${BASE_URL}';
    const partnerId = '${PARTNER_ID}';
    const apiKey    = '${API_KEY}';
    const count     = ${count};

    let escrowIds = [];
    if (existsSync('${escrow_ids_file}')) {
      escrowIds = readFileSync('${escrow_ids_file}','utf8').split('\n').map(s=>s.trim()).filter(Boolean);
    }
    if (escrowIds.length === 0) {
      for (let i=0;i<count;i++) escrowIds.push(crypto.randomUUID());
    }

    const entries = [];
    for (let i=0;i<count;i++) {
      const escrowId = escrowIds[i % escrowIds.length];
      if (i % 2 === 0) {
        const body = JSON.stringify({ provider: 'SANDBOX_PSP' });
        entries.push({ request: {
          method: 'POST',
          url: baseUrl + '/api/v1/escrows/' + escrowId + '/request-release',
          headers: [
            { name:'Content-Type', value:'application/json' },
            { name:'x-partner-id', value: partnerId },
            { name:'x-api-key', value: apiKey },
            { name:'Idempotency-Key', value: crypto.randomUUID() },
          ],
          postData: { text: body, mimeType:'application/json' },
        }});
      } else {
        const body = JSON.stringify({ reason: 'Load test dispatch #' + i });
        entries.push({ request: {
          method: 'POST',
          url: baseUrl + '/api/v1/escrows/' + escrowId + '/mark-dispatched',
          headers: [
            { name:'Content-Type', value:'application/json' },
            { name:'x-partner-id', value: partnerId },
            { name:'x-api-key', value: apiKey },
          ],
          postData: { text: body, mimeType:'application/json' },
        }});
      }
    }
    writeFileSync('${out}', JSON.stringify({ log: { entries } }));
  "
}

# ── Pre-requisitos ───────────────────────────────────────────────────
check_prerequisites() {
  log_header "Verificacao de pre-requisitos"

  if npx autocannon --version &>/dev/null; then
    log_ok "autocannon disponivel ($(npx autocannon --version 2>&1 | head -1))"
  else
    log_error "autocannon nao encontrado. Instale com: npm install -g autocannon"
    exit 1
  fi

  if command -v node &>/dev/null; then
    log_ok "node disponivel ($(node --version))"
  else
    log_error "node nao encontrado."
    exit 1
  fi

  local health_status
  health_status=$(curl -s -o /dev/null -w '%{http_code}' \
    "${BASE_URL}/api/v1/ops/health/live" 2>/dev/null || echo "000")
  if [[ "$health_status" == "200" ]]; then
    log_ok "BASE_URL acessivel (${BASE_URL})"
  else
    log_error "BASE_URL inacessivel (${BASE_URL}) — health/live retornou ${health_status}"
    exit 1
  fi

  [[ -z "$API_KEY" ]] && { log_error "API_KEY obrigatoria."; exit 1; }
  log_ok "API_KEY fornecida"

  if [[ -z "$PARTNER_ID" ]]; then
    log_warn "PARTNER_ID nao fornecido. A tentar descobrir..."
    PARTNER_ID=$(curl -s -H "x-partner-id: any" -H "x-api-key: ${API_KEY}" \
      "${BASE_URL}/api/v1/partners/me" 2>/dev/null \
      | node_eval "import {createInterface}from'readline';let d='';const rl=createInterface({input:process.stdin});rl.on('line',l=>{d+=l});rl.on('close',()=>{try{console.log(JSON.parse(d).id||'')}catch{console.log('')}});")
    if [[ -n "$PARTNER_ID" ]]; then
      log_ok "PARTNER_ID descoberto: ${PARTNER_ID}"
    else
      log_warn "Nao foi possivel descobrir PARTNER_ID."
    fi
  fi

  [[ -z "${OPS_KEY:-}" ]] && log_warn "OPS_INTERNAL_API_KEY nao definida." || log_ok "OPS_INTERNAL_API_KEY definida"
  [[ -z "$WEBHOOK_SECRET" ]] && log_warn "WEBHOOK_SECRET nao fornecido (cenario 4 usara placeholder)."

  log_ok "Pre-requisitos validados."
}

# ── Cenarios ─────────────────────────────────────────────────────────

scenario_1_health() {
  log_header "Cenario 1: Baseline — Health Check"
  local dur="${DURATION_OVERRIDE:-30}" conn="${CONN_OVERRIDE:-10}"

  local f1=$(run_autocannon "s1_live" "GET" "${BASE_URL}/api/v1/ops/health/live" "$dur" "$conn")
  local f2=""
  if [[ -n "${OPS_KEY:-}" ]]; then
    f2=$(run_autocannon "s1_ready" "GET" "${BASE_URL}/api/v1/ops/health/ready" "$dur" "$conn" \
      -H "x-internal-api-key: ${OPS_KEY}")
  fi

  local r1=$(parse_autocannon_result "$f1")
  local r2='{"avg":"N/A","p95":"N/A","p99":"N/A","reqSec":"N/A","totalReqs":0,"errors":0,"errorRate":"0.00"}'
  [[ -n "$f2" ]] && r2=$(parse_autocannon_result "$f2")

  echo "{\"live\": $r1, \"ready\": $r2}" > "${RESULTS_DIR}/s1_summary.json"
  local live_avg=$(echo "$r1" | node_eval "import {createInterface}from'readline';let d='';const rl=createInterface({input:process.stdin});rl.on('line',l=>{d+=l});rl.on('close',()=>{console.log(JSON.parse(d).avg);});")
  log_info "GET /health/live — avg: ${live_avg}ms"
}

scenario_2_create_escrows() {
  log_header "Cenario 2: Criacao de Escrows com Idempotencia"
  if [[ -z "$PARTNER_ID" ]]; then log_error "PARTNER_ID necessario."; return 1; fi

  local dur="${DURATION_OVERRIDE:-60}" conn="${CONN_OVERRIDE:-20}"
  local har_file="${RESULTS_DIR}/s2_requests.har"
  gen_har_create 200 "$har_file"

  local f1=$(run_autocannon_har "s2_create" "$har_file" "$BASE_URL" "$dur" "$conn")
  local r1=$(parse_autocannon_result "$f1")
  echo "{\"create\": $r1}" > "${RESULTS_DIR}/s2_summary.json"

  # Recolher IDs
  if [[ -n "$PARTNER_ID" && -n "$API_KEY" ]]; then
    log_info "A recolher IDs de escrows criados..."
    curl -s -H "x-partner-id: ${PARTNER_ID}" -H "x-api-key: ${API_KEY}" \
      "${BASE_URL}/api/v1/escrows?limit=50" 2>/dev/null \
      | node_eval "
        import {createInterface}from'readline';
        import {writeFileSync}from'fs';
        let d='';const rl=createInterface({input:process.stdin});
        rl.on('line',l=>{d+=l});
        rl.on('close',()=>{
          try{const j=JSON.parse(d);const items=j.data||j.items||j||[];
          const ids=(Array.isArray(items)?items:(Array.isArray(j)?j:[])).map(x=>x.id).filter(Boolean);
          writeFileSync('${ESCROW_IDS_FILE}',ids.join('\n')+'\n');
          console.log(ids.length+' IDs');}catch{console.log('0 IDs');}
        });
      " 2>/dev/null || log_warn "Nao foi possivel recolher IDs dos escrows criados."
  fi
}

scenario_3_read_escrows() {
  log_header "Cenario 3: Leitura Concorrente"
  if [[ -z "$PARTNER_ID" ]]; then log_error "PARTNER_ID necessario."; return 1; fi

  local dur="${DURATION_OVERRIDE:-45}" conn="${CONN_OVERRIDE:-30}"
  local f1=$(run_autocannon "s3_list" "GET" "${BASE_URL}/api/v1/escrows?limit=20" "$dur" "$conn" \
    -H "x-partner-id: ${PARTNER_ID}" -H "x-api-key: ${API_KEY}")

  local detail_url="${BASE_URL}/api/v1/escrows/00000000-0000-0000-0000-000000000000"
  if [[ -f "$ESCROW_IDS_FILE" && -s "$ESCROW_IDS_FILE" ]]; then
    local first_id=$(head -1 "$ESCROW_IDS_FILE")
    detail_url="${BASE_URL}/api/v1/escrows/${first_id}"
  fi

  local f2=$(run_autocannon "s3_detail" "GET" "$detail_url" "$dur" "$conn" \
    -H "x-partner-id: ${PARTNER_ID}" -H "x-api-key: ${API_KEY}")

  local r1=$(parse_autocannon_result "$f1")
  local r2=$(parse_autocannon_result "$f2")
  echo "{\"list\": $r1, \"detail\": $r2}" > "${RESULTS_DIR}/s3_summary.json"
}

scenario_4_webhooks() {
  log_header "Cenario 4: Rajada de Webhooks PSP (Sandbox)"
  local dur="${DURATION_OVERRIDE:-45}" conn="${CONN_OVERRIDE:-15}"

  if [[ -z "$WEBHOOK_SECRET" ]]; then
    log_warn "WEBHOOK_SECRET nao definido. A usar placeholder — aguarde erros 401."
    WEBHOOK_SECRET="0000000000000000000000000000000000000000000000000000000000000000"
  fi

  local har_file="${RESULTS_DIR}/s4_requests.har"
  gen_har_webhook 150 "$har_file"

  local f1=$(run_autocannon_har "s4_webhooks" "$har_file" "$BASE_URL" "$dur" "$conn")
  local r1=$(parse_autocannon_result "$f1")
  echo "{\"webhooks\": $r1}" > "${RESULTS_DIR}/s4_summary.json"
}

scenario_5_transitions() {
  log_header "Cenario 5: Transicoes de Estado + Libertacao"
  if [[ -z "$PARTNER_ID" ]]; then log_error "PARTNER_ID necessario."; return 1; fi

  local dur="${DURATION_OVERRIDE:-60}" conn="${CONN_OVERRIDE:-10}"
  local har_file="${RESULTS_DIR}/s5_requests.har"
  gen_har_transition 100 "$har_file" "${ESCROW_IDS_FILE:-/dev/null}"

  local f1=$(run_autocannon_har "s5_transitions" "$har_file" "$BASE_URL" "$dur" "$conn")
  local r1=$(parse_autocannon_result "$f1")
  echo "{\"transitions\": $r1}" > "${RESULTS_DIR}/s5_summary.json"
}

scenario_6_sustained_load() {
  log_header "Cenario 6: Carga Sustentada (30 minutos)"
  if [[ -z "$PARTNER_ID" ]]; then log_error "PARTNER_ID necessario."; return 1; fi

  local total_dur="${DURATION_OVERRIDE:-1800}" conn="${CONN_OVERRIDE:-10}"
  local loop_dur=60
  local loops=$(( total_dur / loop_dur ))
  log_info "Duracao total: ${total_dur}s (${loops} loops de ${loop_dur}s)"

  local backlog_before=$(backlog_count)
  echo "backlog_before: ${backlog_before}" > "${RESULTS_DIR}/s6_state.txt"

  local har_create="${RESULTS_DIR}/s6_create.har"
  local har_webhook="${RESULTS_DIR}/s6_webhook.har"
  local har_transition="${RESULTS_DIR}/s6_transition.har"

  gen_har_create 100 "$har_create"
  gen_har_webhook 80 "$har_webhook"
  gen_har_transition 80 "$har_transition" "${ESCROW_IDS_FILE:-/dev/null}"

  local s6_dir="${RESULTS_DIR}/s6_loops"; mkdir -p "$s6_dir"

  for (( loop=1; loop<=loops; loop++ )); do
    log_info "Loop ${loop}/${loops}..."
    npx autocannon -c "$conn" -d "$loop_dur" -j --har "$har_create"     "$BASE_URL" > "${s6_dir}/create_${loop}.json"     2>/dev/null &
    npx autocannon -c "$conn" -d "$loop_dur" -j --har "$har_webhook"    "$BASE_URL" > "${s6_dir}/webhook_${loop}.json"    2>/dev/null &
    npx autocannon -c "$conn" -d "$loop_dur" -j --har "$har_transition" "$BASE_URL" > "${s6_dir}/transition_${loop}.json" 2>/dev/null &
    wait

    if (( loop % 5 == 0 || loop == loops )); then
      local bl=$(backlog_count)
      echo "loop_${loop}: backlog=${bl}" >> "${RESULTS_DIR}/s6_state.txt"
      if [[ -n "${OPS_KEY:-}" ]]; then
        curl -s -H "x-internal-api-key: ${OPS_KEY}" \
          "${BASE_URL}/api/v1/ops/health/ready" >> "${RESULTS_DIR}/s6_readiness.log" 2>/dev/null || true
      fi
    fi
  done

  log_info "A agregar resultados dos ${loops} loops..."
  node_eval "
    import { readFileSync, readdirSync } from 'fs';
    import { join } from 'path';
    const dir = '${s6_dir}';
    for (const t of ['create','webhook','transition']) {
      let totalReqs=0, totalErrors=0;
      const latencies=[];
      const files=readdirSync(dir).filter(f=>f.startsWith(t+'_'));
      for (const f of files) {
        const raw=readFileSync(join(dir,f),'utf8');
        const lines=raw.trim().split('\n');
        for (const line of lines) {
          try{const o=JSON.parse(line);if(o.requests)totalReqs+=o.requests.total||0;totalErrors+=(o.errors||0)+(o.timeouts||0)+(o.non2xx||0);}catch{}
        }
        const last=lines[lines.length-1];
        try{const o=JSON.parse(last);if(o.latency)latencies.push(o.latency);}catch{}
      }
      const avgLat=latencies.length>0 ? latencies.reduce((s,l)=>s+(l.average||0),0)/latencies.length : 0;
      console.log(JSON.stringify({type:t,totalReqs,totalErrors,errorRate:totalReqs>0?((totalErrors/totalReqs)*100).toFixed(2):'0.00',avgLatency:avgLat.toFixed(1)}));
    }
  " > "${RESULTS_DIR}/s6_aggregate.json"

  local backlog_after=$(backlog_count)
  echo "backlog_after: ${backlog_after}" >> "${RESULTS_DIR}/s6_state.txt"
  log_info "Backlog outbox: antes=${backlog_before}, depois=${backlog_after}"
}

# ── Relatorio ────────────────────────────────────────────────────────
generate_report() {
  log_header "Relatorio Consolidado"
  local report="${RESULTS_DIR}/summary.txt"

  cat > "$report" << EOF
╔══════════════════════════════════════════════════════════════╗
║        Arkhe Core — Relatorio de Teste de Carga             ║
╚══════════════════════════════════════════════════════════════╝

Data:        $(date -u +%Y-%m-%dT%H:%M:%SZ)
BASE_URL:    ${BASE_URL}
PARTNER_ID:  ${PARTNER_ID:-N/A}

┌────────────────────┬──────────┬──────────┬──────────┬──────────┬──────────┬──────────┐
│ Cenario            │ Media(ms)│ P95 (ms) │ P99 (ms) │ Reqs/s   │ TotalReq │ Erro(%)  │
├────────────────────┼──────────┼──────────┼──────────┼──────────┼──────────┼──────────┤
EOF

  # Tabela
  node_eval "
    import { readFileSync, existsSync } from 'fs';
    import { join } from 'path';
    const dir = process.argv[1];
    function read(n) {
      const f = join(dir, 's'+n+'_summary.json');
      if (!existsSync(f)) return null;
      return JSON.parse(readFileSync(f,'utf8'));
    }
    function row(name, obj) {
      const a=(obj.avg||'N/A').toString().padStart(8);
      const p=(obj.p95||'N/A').toString().padStart(8);
      const q=(obj.p99||'N/A').toString().padStart(8);
      const r=(obj.reqSec||'N/A').toString().padStart(8);
      const t=(obj.totalReqs||0).toString().padStart(8);
      const e=(obj.errorRate||'0.00').toString().padStart(8);
      console.log('│ '+name.padEnd(19)+'│'+a+' │'+p+' │'+q+' │'+r+' │'+t+' │'+e+' │');
    }
    const s1=read(1); if(s1){if(s1.live)row('Health Live',s1.live);if(s1.ready&&s1.ready.totalReqs>0)row('Health Ready',s1.ready);}
    const s2=read(2); if(s2&&s2.create) row('Create Escrows',s2.create);
    const s3=read(3); if(s3){if(s3.list)row('List Escrows',s3.list);if(s3.detail)row('Detail Escrow',s3.detail);}
    const s4=read(4); if(s4&&s4.webhooks) row('Webhooks PSP',s4.webhooks);
    const s5=read(5); if(s5&&s5.transitions) row('Transitions/Release',s5.transitions);
  " "$RESULTS_DIR" >> "$report"

  cat >> "$report" << 'EOF'
└────────────────────┴──────────┴──────────┴──────────┴──────────┴──────────┴──────────┘

EOF

  # Cenario 6
  if [[ -f "${RESULTS_DIR}/s6_aggregate.json" ]]; then
    echo "── Cenario 6: Carga Sustentada ──" >> "$report"
    node_eval "
      import { readFileSync } from 'fs';
      const raw = readFileSync('${RESULTS_DIR}/s6_aggregate.json','utf8');
      const items = raw.trim().split('\n').filter(Boolean);
      for (const item of items) {
        try {
          const j=JSON.parse(item);
          console.log('  '+j.type+': '+j.totalReqs+' reqs, '+j.totalErrors+' erros ('+j.errorRate+'%), lat media '+j.avgLatency+'ms');
        } catch {}
      }
    " >> "$report" 2>/dev/null

    if [[ -f "${RESULTS_DIR}/s6_state.txt" ]]; then
      echo "" >> "$report"
      echo "Estado do outbox:" >> "$report"
      cat "${RESULTS_DIR}/s6_state.txt" >> "$report"
    fi
    echo "" >> "$report"
  fi

  # Backlog final
  local final_backlog=$(backlog_count)
  echo "Backlog do Outbox (final): ${final_backlog}" >> "$report"
  echo "" >> "$report"

  # Status workers
  if [[ -n "${OPS_KEY:-}" ]]; then
    echo "── Status dos Workers ──" >> "$report"
    curl -s -H "x-internal-api-key: ${OPS_KEY}" \
      "${BASE_URL}/api/v1/ops/health/ready" 2>/dev/null \
      | node_eval "
        import {createInterface}from'readline';
        let d='';const rl=createInterface({input:process.stdin});
        rl.on('line',l=>{d+=l});
        rl.on('close',()=>{
          try{const j=JSON.parse(d);if(j.checks&&j.checks.workers)console.log(JSON.stringify(j.checks.workers,null,2));else console.log('N/A');}
          catch{console.log('N/A');}
        });
      " >> "$report" 2>/dev/null
    echo "" >> "$report"
  fi

  # Thresholds e analise
  cat >> "$report" << 'EOF'
── Thresholds de Referencia ──
  Health:          media < 50ms, zero erros
  Create escrow:   p95 < 1s, erro < 1%
  Read escrow:     p95 < 500ms
  Webhooks:        p95 < 1s
  Transitions:     p95 < 2s

── Analise Automatica ──
EOF

  node_eval "
    import { readFileSync, existsSync } from 'fs';
    import { join } from 'path';
    const dir = process.argv[1];
    const warnings = [];

    function checkSummary(file, label, p95Limit, errLimit) {
      if (!existsSync(file)) return;
      let data;
      try { data = JSON.parse(readFileSync(file,'utf8')); } catch { return; }
      function check(obj, name) {
        const p95=parseFloat(obj.p95), errRate=parseFloat(obj.errorRate);
        if (!isNaN(p95) && p95Limit>0 && p95>p95Limit)
          warnings.push('ALERTA: '+label+' / '+name+' — p95='+obj.p95+'ms excede limite de '+p95Limit+'ms');
        if (!isNaN(errRate) && errRate>errLimit)
          warnings.push('ALERTA: '+label+' / '+name+' — taxa de erro='+obj.errorRate+'% excede limite de '+errLimit+'%');
      }
      if (data.live) check(data.live, label+' Live');
      if (data.ready && data.ready.totalReqs>0) check(data.ready, label+' Ready');
      if (data.create) check(data.create, label);
      if (data.list) check(data.list, label+' List');
      if (data.detail) check(data.detail, label+' Detail');
      if (data.webhooks) check(data.webhooks, label);
      if (data.transitions) check(data.transitions, label);
    }

    checkSummary(join(dir,'s1_summary.json'),'S1-Health',50,1);
    checkSummary(join(dir,'s2_summary.json'),'S2-Create',1000,1);
    checkSummary(join(dir,'s3_summary.json'),'S3-Read',500,5);
    checkSummary(join(dir,'s4_summary.json'),'S4-Webhooks',1000,50);
    checkSummary(join(dir,'s5_summary.json'),'S5-Transitions',2000,20);

    if (warnings.length===0) {
      console.log('  Nenhum threshold excedido. Sistema dentro dos parametros esperados.');
    } else {
      for (const w of warnings) console.log('  '+w);
      console.log('');
      console.log('Recomendacoes:');
      console.log('  1. Verificar conexoes de base de dados (pool size, latencia)');
      console.log('  2. Verificar Redis (rate limiting, latencia)');
      console.log('  3. Verificar CPU/memoria do container app');
      console.log('  4. Considerar aumentar WORKER_BATCH_SIZE ou CONCURRENCY');
      console.log('  5. Considerar escalar horizontalmente (mais replicas)');
    }
  " "$RESULTS_DIR" >> "$report"

  echo "" >> "$report"
  echo "Ficheiros detalhados disponiveis em: ${RESULTS_DIR}/" >> "$report"

  log_ok "Relatorio salvo em: ${report}"
}

# ── Main ─────────────────────────────────────────────────────────────
main() {
  echo ""
  echo -e "${BOLD}╔══════════════════════════════════════════════════════════════╗${NC}"
  echo -e "${BOLD}║     Arkhe Core — Teste de Carga (Sprint 2)                  ║${NC}"
  echo -e "${BOLD}╚══════════════════════════════════════════════════════════════╝${NC}"
  echo ""
  echo "BASE_URL:    ${BASE_URL}"
  echo "API_KEY:     ${API_KEY:0:12}..."
  echo "PARTNER_ID:  ${PARTNER_ID:-N/A}"
  echo "Resultados:  ${RESULTS_DIR}"
  echo ""

  check_prerequisites

  local scenarios_to_run=()
  if [[ -n "$SCENARIO_FILTER" ]]; then
    scenarios_to_run=("$SCENARIO_FILTER")
    log_info "A executar apenas cenario ${SCENARIO_FILTER}"
  else
    scenarios_to_run=(1 2 3 4 5 6)
  fi

  for s in "${scenarios_to_run[@]}"; do
    case "$s" in
      1) scenario_1_health ;;
      2) scenario_2_create_escrows ;;
      3) scenario_3_read_escrows ;;
      4) scenario_4_webhooks ;;
      5) scenario_5_transitions ;;
      6) scenario_6_sustained_load ;;
      *) log_error "Cenario desconhecido: ${s}" ;;
    esac
  done

  generate_report

  echo ""
  echo -e "${GREEN}${BOLD}Teste de carga concluido.${NC}"
  echo -e "Resultados: ${BOLD}${RESULTS_DIR}/${NC}"
  echo -e "Relatorio:  ${BOLD}${RESULTS_DIR}/summary.txt${NC}"
  echo ""
}

main
