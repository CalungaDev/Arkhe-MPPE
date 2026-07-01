#!/usr/bin/env node

/**
 * Valida os ficheiros demo-data/*.json contra o schema do Arkhe Core.
 *
 * Usa uma cópia hardcoded do enum EscrowStatus para evitar dependências
 * de build (Prisma generate, npm ci) e executar instantaneamente no CI.
 *
 * Uso: node scripts/validate-demo-data.js [--json]
 *   --json   output em JSON para consumo por outras ferramentas
 */

const fs = require("node:fs");
const path = require("node:path");

// ---------------------------------------------------------------------------
// Enum EscrowStatus (mantido em sincronia com prisma/schema.prisma)
// ---------------------------------------------------------------------------
const VALID_ESCROW_STATUSES = new Set([
  "DRAFT",
  "PENDING_DEPOSIT",
  "FUNDS_SECURED",
  "DEPOSIT_FAILED",
  "DEPOSIT_EXPIRED",
  "FULFILLMENT_PENDING",
  "DISPATCHED",
  "DELIVERED",
  "INSPECTION_WINDOW",
  "RELEASE_PENDING",
  "RELEASE_FAILED",
  "COMPLETED",
  "DISPUTE",
  "REFUND_PENDING",
  "REFUND_FAILED",
  "REFUNDED",
  "CANCELLED",
  "MANUAL_REVIEW",
]);

const REQUIRED_FIELDS = ["id", "amount", "status", "createdAt", "buyerReference", "sellerReference"];
const LEGACY_FIELDS = ["buyer", "seller", "buyer_phone", "seller_phone"];
const ID_PREFIX = "ESC-";

const DEMO_DATA_DIR = path.resolve(__dirname, "..", "demo-data");

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------

function validatePaymentsFile(filePath) {
  const errors = [];
  const warnings = [];
  const stats = {
    total: 0,
    statusDistribution: {},
  };

  let data;
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    data = JSON.parse(raw);
  } catch (err) {
    return { ok: false, errors: [`Falha ao ler/parse ${filePath}: ${err.message}`], warnings: [], stats };
  }

  const payments = data?.payments;
  if (!Array.isArray(payments)) {
    return { ok: false, errors: [`Formato inesperado: esperado objeto com array 'payments' em ${filePath}`], warnings: [], stats };
  }

  if (typeof data.nextId !== "number") {
    warnings.push("Campo 'nextId' ausente ou não numérico");
  }

  for (const payment of payments) {
    stats.total++;

    // Required fields
    for (const field of REQUIRED_FIELDS) {
      if (payment[field] === undefined || payment[field] === null) {
        errors.push(`${payment.id || "<sem-id>"}: campo obrigatorio '${field}' ausente`);
      }
    }

    // ID prefix
    const pid = payment.id;
    if (pid && typeof pid === "string" && !pid.startsWith(ID_PREFIX)) {
      errors.push(`${pid}: ID deve comecar com '${ID_PREFIX}'`);
    }

    // Status
    const status = payment.status;
    if (status) {
      stats.statusDistribution[status] = (stats.statusDistribution[status] || 0) + 1;
      if (!VALID_ESCROW_STATUSES.has(status)) {
        errors.push(`${pid}: status '${status}' nao e um valor valido de EscrowStatus`);
      }
    }

    // Legacy fields
    for (const field of LEGACY_FIELDS) {
      if (payment[field] !== undefined) {
        errors.push(`${pid}: campo legacy '${field}' encontrado (deve ser buyerReference/sellerReference)`);
      }
    }

    // Amount type
    if (payment.amount !== undefined && typeof payment.amount !== "number") {
      errors.push(`${pid}: 'amount' deve ser numerico`);
    }

    // Date format (light check)
    if (payment.createdAt && !/^\d{4}-\d{2}-\d{2}T/.test(payment.createdAt)) {
      errors.push(`${pid}: 'createdAt' nao parece ser ISO 8601`);
    }
    if (payment.deliveredAt && !/^\d{4}-\d{2}-\d{2}T/.test(payment.deliveredAt)) {
      errors.push(`${pid}: 'deliveredAt' nao parece ser ISO 8601`);
    }
  }

  // Duplicate IDs
  const ids = payments.map((p) => p.id).filter(Boolean);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length > 0) {
    errors.push(`IDs duplicados encontrados: ${[...new Set(dupes)].join(", ")}`);
  }

  return { ok: errors.length === 0, errors, warnings, stats };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  const jsonOutput = process.argv.includes("--json");

  if (!fs.existsSync(DEMO_DATA_DIR)) {
    const msg = "Diretorio demo-data/ nao encontrado";
    if (jsonOutput) {
      console.log(JSON.stringify({ ok: false, errors: [msg] }));
    } else {
      console.error(msg);
    }
    process.exit(1);
  }

  const files = fs
    .readdirSync(DEMO_DATA_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => path.join(DEMO_DATA_DIR, f));

  if (files.length === 0) {
    const msg = "Nenhum ficheiro JSON encontrado em demo-data/";
    if (jsonOutput) {
      console.log(JSON.stringify({ ok: false, errors: [msg] }));
    } else {
      console.error(msg);
    }
    process.exit(1);
  }

  const results = files.map(validatePaymentsFile);
  const hasErrors = results.some((r) => !r.ok);
  const allErrors = results.flatMap((r) => r.errors);
  const allWarnings = results.flatMap((r) => r.warnings);

  if (jsonOutput) {
    console.log(
      JSON.stringify(
        {
          ok: !hasErrors,
          files: results.map((r, i) => ({
            file: path.basename(files[i]),
            total: r.stats.total,
            statusDistribution: r.stats.statusDistribution,
            errors: r.errors,
            warnings: r.warnings,
          })),
        },
        null,
        2,
      ),
    );
  } else {
    if (!hasErrors) {
      for (const [i, r] of results.entries()) {
        const rel = path.basename(files[i]);
        const dist = Object.entries(r.stats.statusDistribution)
          .map(([k, v]) => `${k}: ${v}`)
          .join(", ");
        console.log(`  ${rel}: ${r.stats.total} payments OK (${dist})`);
      }
      console.log("\n✓ Todos os ficheiros demo-data validos.");
    } else {
      console.error(`\n✗ ${allErrors.length} erro(s) encontrado(s):\n`);
      for (const err of allErrors) {
        console.error(`  - ${err}`);
      }
      if (allWarnings.length > 0) {
        console.error();
        for (const w of allWarnings) {
          console.warn(`  ⚠ ${w}`);
        }
      }
      console.error();
    }
  }

  process.exit(hasErrors ? 1 : 0);
}

main();
