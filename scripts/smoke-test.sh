#!/usr/bin/env bash
# =============================================================================
# Arkhe Core — Smoke Tests (Staging)
# =============================================================================
# Runs a battery of quick checks against a deployed staging instance.
# Designed to be run from CI after deploy.
#
# Required env vars:
#   STAGING_BASE_URL      — e.g. https://staging.arkhe.example.com
#   OPS_INTERNAL_API_KEY  — internal API key for ops endpoints
# =============================================================================

set -euo pipefail

BASE_URL="${STAGING_BASE_URL:-http://localhost:3000}"
OPS_KEY="${OPS_INTERNAL_API_KEY:-}"

RED='[0;31m'
GREEN='[0;32m'
YELLOW='[0;33m'
NC='[0m'

PASSED=0
FAILED=0
RETRIES=3
RETRY_DELAY=10

# check_no_header: simple GET request, no extra headers
check_no_header() {
  local name="$1"
  local url="$2"
  local expected="${3:-200}"

  local attempt=1
  while [[ $attempt -le $RETRIES ]]; do
    local status
    status=$(curl -s -o /dev/null -w '%{http_code}' "$url" 2>/dev/null || echo "000")

    if [[ "$status" == "$expected" ]]; then
      echo -e "  ${GREEN}PASS${NC} $name (HTTP $status)"
      PASSED=$((PASSED + 1))
      return 0
    fi

    if [[ $attempt -lt $RETRIES ]]; then
      echo -e "  ${YELLOW}RETRY${NC} $name — got $status, attempt $attempt/$RETRIES"
      sleep "$RETRY_DELAY"
    fi
    attempt=$((attempt + 1))
  done

  echo -e "  ${RED}FAIL${NC} $name — expected $expected, got $status (after $RETRIES attempts)"
  FAILED=$((FAILED + 1))
  return 1
}

# check_with_header: GET request with an extra header
check_with_header() {
  local name="$1"
  local url="$2"
  local header_name="$3"
  local header_value="$4"
  local expected="${5:-200}"

  local attempt=1
  while [[ $attempt -le $RETRIES ]]; do
    local status
    status=$(curl -s -o /dev/null -w '%{http_code}'       -H "${header_name}: ${header_value}"       "$url" 2>/dev/null || echo "000")

    if [[ "$status" == "$expected" ]]; then
      echo -e "  ${GREEN}PASS${NC} $name (HTTP $status)"
      PASSED=$((PASSED + 1))
      return 0
    fi

    if [[ $attempt -lt $RETRIES ]]; then
      echo -e "  ${YELLOW}RETRY${NC} $name — got $status, attempt $attempt/$RETRIES"
      sleep "$RETRY_DELAY"
    fi
    attempt=$((attempt + 1))
  done

  echo -e "  ${RED}FAIL${NC} $name — expected $expected, got $status (after $RETRIES attempts)"
  FAILED=$((FAILED + 1))
  return 1
}

echo ""
echo -e "${YELLOW}=== Arkhe Core — Smoke Tests ===${NC}"
echo "Target: $BASE_URL"
echo ""

# ── Liveness ──────────────────────────────────────────────────────────
check_no_header "Liveness probe"   "$BASE_URL/api/v1/ops/health/live"   200

# ── Readiness ─────────────────────────────────────────────────────────
if [[ -n "$OPS_KEY" ]]; then
  check_with_header "Readiness probe"     "$BASE_URL/api/v1/ops/health/ready"     "x-internal-api-key" "$OPS_KEY"     200
else
  echo -e "  ${YELLOW}SKIP${NC} Readiness probe (OPS_INTERNAL_API_KEY not set)"
fi

# ── API Docs (Scalar) ────────────────────────────────────────────────
check_no_header "API reference (Scalar)"   "$BASE_URL/api/v1/reference"   200

# ── Swagger JSON ──────────────────────────────────────────────────────
check_no_header "Swagger JSON (fallback)"   "$BASE_URL/api/v1/docs-json"   200

# ── CORS headers ──────────────────────────────────────────────────────
cors_header=$(curl -s -I -X OPTIONS "$BASE_URL/api/v1/ops/health/live"   -H "origin: https://example.com"   -H "access-control-request-method: GET" 2>/dev/null | grep -i "access-control" || echo "")

if [[ -n "$cors_header" ]]; then
  echo -e "  ${GREEN}PASS${NC} CORS headers present"
  PASSED=$((PASSED + 1))
else
  echo -e "  ${YELLOW}WARN${NC} No CORS headers detected (may be intentional for non-browser endpoints)"
fi

# ── Prometheus Metrics ────────────────────────────────────────────────
if [[ -n "$OPS_KEY" ]]; then
  check_with_header "Prometheus metrics"     "$BASE_URL/api/v1/ops/metrics"     "x-internal-api-key" "$OPS_KEY"     200
fi

# ── Summary ───────────────────────────────────────────────────────────
echo ""
echo -e "${YELLOW}=== Results ===${NC}"
echo -e "  Passed: ${GREEN}$PASSED${NC}"
if [[ $FAILED -gt 0 ]]; then
  echo -e "  Failed: ${RED}$FAILED${NC}"
  echo ""
  exit 1
else
  echo -e "  Failed: 0"
  echo ""
  echo -e "${GREEN}All smoke tests passed.${NC}"
fi
