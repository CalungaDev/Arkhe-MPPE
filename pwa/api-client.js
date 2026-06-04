const DEFAULT_PROVIDER_CODE = 'SANDBOX_PSP';

function trim(value) {
  return String(value ?? '').trim();
}

function randomId(prefix) {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }

  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeConfig(input = {}) {
  return {
    baseUrl: trim(input.baseUrl),
    partnerId: trim(input.partnerId),
    apiKey: trim(input.apiKey),
    adminToken: trim(input.adminToken),
    providerCode: trim(input.providerCode) || DEFAULT_PROVIDER_CODE,
  };
}

function hasPartnerConfig(config) {
  return Boolean(config.baseUrl && config.partnerId && config.apiKey);
}

function hasSandboxConfig(config) {
  return Boolean(config.baseUrl && config.adminToken);
}

function joinUrl(baseUrl, path) {
  return `${baseUrl.replace(/\/+$/u, '')}${path}`;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'omit',
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers ?? {}),
    },
  });

  const text = await response.text();
  const data = text ? tryParseJson(text) : null;

  if (!response.ok) {
    const message = data?.message || data?.error || response.statusText || 'Request failed';
    throw new Error(message);
  }

  return data;
}

function tryParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function buildDemoTransaction(config, draft) {
  const transactionId = randomId('txn');
  const arkheReference = draft.externalReference || randomId('arkhe');
  const createdAt = nowIso();

  return {
    id: transactionId,
    externalReference: draft.externalReference || arkheReference,
    amountMinor: String(draft.amountMinor),
    currency: draft.currency,
    buyerReference: draft.buyerReference,
    sellerReference: draft.sellerReference,
    description: draft.description || '',
    escrowStrategy: draft.escrowStrategy || 'STANDARD',
    status: 'PENDING_DEPOSIT',
    createdAt,
    updatedAt: createdAt,
    transport: 'demo-only',
    arkheReference,
    providerCode: config.providerCode,
    buyerPaidAt: null,
    deliveredAt: null,
    disputedAt: null,
    completedAt: null,
    refundRequestedAt: null,
    decision: null,
    financialExecutorReference: null,
    instructions: [],
  };
}

function buildDemoInstruction(type, transaction, status) {
  const createdAt = nowIso();

  return {
    id: randomId('pi'),
    transactionId: transaction.id,
    type,
    amountMinor: transaction.amountMinor,
    currency: transaction.currency,
    status,
    providerCode: transaction.providerCode || DEFAULT_PROVIDER_CODE,
    providerReference: `${transaction.providerCode || DEFAULT_PROVIDER_CODE}_${type.toLowerCase()}_${transaction.id.slice(0, 8)}`,
    idempotencyKey: randomId(type.toLowerCase()),
    createdAt,
    updatedAt: createdAt,
    failureCode: null,
    failureMessage: null,
    transport: 'demo-only',
  };
}

function normalizeEscrowResponse(escrow, transport, config, draft) {
  const createdAt = escrow.createdAt || nowIso();

  return {
    id: escrow.id,
    externalReference: escrow.externalReference ?? draft.externalReference ?? null,
    amountMinor: String(escrow.amountMinor ?? draft.amountMinor ?? ''),
    currency: escrow.currency ?? draft.currency ?? '',
    buyerReference: escrow.buyerReference ?? draft.buyerReference ?? '',
    sellerReference: escrow.sellerReference ?? draft.sellerReference ?? '',
    description: escrow.description ?? draft.description ?? '',
    escrowStrategy: escrow.escrowStrategy ?? draft.escrowStrategy ?? 'STANDARD',
    status: escrow.status ?? 'PENDING_DEPOSIT',
    createdAt,
    updatedAt: escrow.updatedAt || createdAt,
    transport,
    arkheReference: escrow.externalReference || escrow.id,
    providerCode: config.providerCode,
    buyerPaidAt: null,
    deliveredAt: null,
    disputedAt: null,
    completedAt: null,
    refundRequestedAt: null,
    decision: null,
    financialExecutorReference: null,
    instructions: [],
  };
}

function normalizeInstructionResponse(instruction, transport, fallbackType, transaction) {
  const createdAt = instruction.createdAt || nowIso();

  return {
    id: instruction.id || randomId('pi'),
    transactionId: instruction.transactionId || transaction.id,
    type: instruction.type || fallbackType,
    amountMinor: String(instruction.amountMinor ?? transaction.amountMinor),
    currency: instruction.currency ?? transaction.currency,
    status: instruction.status || 'PENDING',
    providerCode: instruction.providerCode || transaction.providerCode || DEFAULT_PROVIDER_CODE,
    providerReference:
      instruction.providerReference || `${instruction.providerCode || transaction.providerCode || DEFAULT_PROVIDER_CODE}_${(instruction.type || fallbackType).toLowerCase()}_${transaction.id.slice(0, 8)}`,
    idempotencyKey: instruction.idempotencyKey || randomId((instruction.type || fallbackType).toLowerCase()),
    createdAt,
    updatedAt: instruction.updatedAt || createdAt,
    failureCode: instruction.failureCode ?? null,
    failureMessage: instruction.failureMessage ?? null,
    transport,
  };
}

function attachInstruction(transaction, instruction) {
  const instructions = [...(transaction.instructions ?? []).filter((entry) => entry.id !== instruction.id), instruction];
  return {
    ...transaction,
    instructions,
    updatedAt: nowIso(),
    financialExecutorReference: instruction.providerReference || transaction.financialExecutorReference || null,
  };
}

function updateTransaction(transaction, patch) {
  return {
    ...transaction,
    ...patch,
    updatedAt: nowIso(),
  };
}

async function fetchLatestInstruction(config, transactionId, type) {
  const instructions = await fetchJson(joinUrl(config.baseUrl, `/escrows/${transactionId}/payment-instructions`), {
    headers: {
      'x-partner-id': config.partnerId,
      'x-api-key': config.apiKey,
    },
  });

  const candidates = Array.isArray(instructions) ? instructions.filter((entry) => entry.type === type) : [];
  return candidates.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))[0] ?? null;
}

export function createProtectedPayApiClient(initialConfig = {}) {
  const config = normalizeConfig(initialConfig);

  return {
    getMode() {
      if (hasPartnerConfig(config) && hasSandboxConfig(config)) {
        return 'backend';
      }

      if (hasPartnerConfig(config)) {
        return 'backend';
      }

      return 'demo-only';
    },

    async createTransaction(draft) {
      const payload = {
        externalReference: draft.externalReference || undefined,
        amountMinor: String(draft.amountMinor),
        currency: draft.currency,
        buyerReference: draft.buyerReference,
        sellerReference: draft.sellerReference,
        description: draft.description || undefined,
        providerCode: draft.providerCode || config.providerCode || undefined,
        escrowStrategy: draft.escrowStrategy || undefined,
      };

      if (hasPartnerConfig(config)) {
        try {
          const escrow = await fetchJson(joinUrl(config.baseUrl, '/escrows'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-partner-id': config.partnerId,
              'x-api-key': config.apiKey,
              'Idempotency-Key': randomId('create'),
            },
            body: JSON.stringify(payload),
          });

          return {
            transaction: normalizeEscrowResponse(escrow, 'backend', config, draft),
            source: 'backend',
          };
        } catch (error) {
          return {
            transaction: buildDemoTransaction(config, draft),
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      return {
        transaction: buildDemoTransaction(config, draft),
        source: 'demo-only',
      };
    },

    async buyerPays(transaction) {
      return {
        transaction: updateTransaction(transaction, {
          buyerPaidAt: nowIso(),
        }),
        source: 'demo-only',
      };
    },

    async confirmFunding(transaction) {
      if (hasSandboxConfig(config) && hasPartnerConfig(config)) {
        try {
          const instruction =
            transaction.instructions?.find((entry) => entry.type === 'DEPOSIT') ??
            (await fetchLatestInstruction(config, transaction.id, 'DEPOSIT'));

          const instructionId = instruction?.id || transaction.depositInstructionId;

          const result = await fetchJson(
            joinUrl(config.baseUrl, `/admin/sandbox/psp/instructions/${instructionId}/succeed`),
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.adminToken}`,
              },
              body: JSON.stringify({
                providerEventId: randomId('provider'),
                reason: 'Protected Pay Demo funding confirmation.',
              }),
            },
          );

          const normalizedInstruction = normalizeInstructionResponse(
            result,
            'sandbox',
            'DEPOSIT',
            transaction,
          );

          const updatedTransaction = attachInstruction(
            updateTransaction(transaction, {
              status: 'FUNDS_SECURED',
            }),
            normalizedInstruction,
          );

          return {
            transaction: updatedTransaction,
            instruction: normalizedInstruction,
            source: 'sandbox',
          };
        } catch (error) {
          const fallbackInstruction = buildDemoInstruction('DEPOSIT', transaction, 'SUCCEEDED');
          return {
            transaction: attachInstruction(
              updateTransaction(transaction, { status: 'FUNDS_SECURED' }),
              fallbackInstruction,
            ),
            instruction: fallbackInstruction,
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      const instruction = buildDemoInstruction('DEPOSIT', transaction, 'SUCCEEDED');
      return {
        transaction: attachInstruction(
          updateTransaction(transaction, { status: 'FUNDS_SECURED' }),
          instruction,
        ),
        instruction,
        source: 'demo-only',
      };
    },

    async markDelivered(transaction, payload = {}) {
      if (hasPartnerConfig(config)) {
        try {
          const result = await fetchJson(joinUrl(config.baseUrl, `/escrows/${transaction.id}/mark-delivered`), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-partner-id': config.partnerId,
              'x-api-key': config.apiKey,
            },
            body: JSON.stringify({
              reason: payload.reason || 'Protected Pay Demo delivery confirmation.',
              deliveryOtp: payload.deliveryOtp || undefined,
            }),
          });

          return {
            transaction: normalizeEscrowResponse(result, 'backend', config, transaction),
            source: 'backend',
          };
        } catch (error) {
          return {
            transaction: updateTransaction(transaction, { status: 'DELIVERED', deliveredAt: nowIso() }),
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      return {
        transaction: updateTransaction(transaction, { status: 'DELIVERED', deliveredAt: nowIso() }),
        source: 'demo-only',
      };
    },

    async confirmDelivery(transaction) {
      return {
        transaction: updateTransaction(transaction, { deliveredAt: nowIso() }),
        source: 'demo-only',
      };
    },

    async emitReleaseInstruction(transaction) {
      if (hasPartnerConfig(config)) {
        try {
          const result = await fetchJson(joinUrl(config.baseUrl, `/escrows/${transaction.id}/request-release`), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-partner-id': config.partnerId,
              'x-api-key': config.apiKey,
              'Idempotency-Key': randomId('release'),
            },
            body: JSON.stringify({
              provider: config.providerCode,
            }),
          });

          const instruction = normalizeInstructionResponse(result, 'backend', 'RELEASE', transaction);
          return {
            transaction: attachInstruction(
              updateTransaction(transaction, { status: 'RELEASE_PENDING' }),
              instruction,
            ),
            instruction,
            source: 'backend',
          };
        } catch (error) {
          const instruction = buildDemoInstruction('RELEASE', transaction, 'PENDING');
          return {
            transaction: attachInstruction(updateTransaction(transaction, { status: 'RELEASE_PENDING' }), instruction),
            instruction,
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      const instruction = buildDemoInstruction('RELEASE', transaction, 'PENDING');
      return {
        transaction: attachInstruction(updateTransaction(transaction, { status: 'RELEASE_PENDING' }), instruction),
        instruction,
        source: 'demo-only',
      };
    },

    async confirmPayout(transaction, instructionInput) {
      if (hasSandboxConfig(config) && hasPartnerConfig(config)) {
        try {
          const instruction =
            instructionInput ??
            transaction.instructions?.find((entry) => entry.type === 'RELEASE') ??
            (await fetchLatestInstruction(config, transaction.id, 'RELEASE'));

          const result = await fetchJson(
            joinUrl(config.baseUrl, `/admin/sandbox/psp/instructions/${instruction.id}/succeed`),
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.adminToken}`,
              },
              body: JSON.stringify({
                providerEventId: randomId('provider'),
                reason: 'Protected Pay Demo payout confirmation.',
              }),
            },
          );

          const normalizedInstruction = normalizeInstructionResponse(
            result,
            'sandbox',
            'RELEASE',
            transaction,
          );

          return {
            transaction: attachInstruction(
              updateTransaction(transaction, {
                status: 'COMPLETED',
                completedAt: nowIso(),
              }),
              normalizedInstruction,
            ),
            instruction: normalizedInstruction,
            source: 'sandbox',
          };
        } catch (error) {
          const fallbackInstruction = buildDemoInstruction('RELEASE', transaction, 'SUCCEEDED');
          return {
            transaction: attachInstruction(
              updateTransaction(transaction, {
                status: 'COMPLETED',
                completedAt: nowIso(),
              }),
              fallbackInstruction,
            ),
            instruction: fallbackInstruction,
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      const instruction = buildDemoInstruction('RELEASE', transaction, 'SUCCEEDED');
      return {
        transaction: attachInstruction(
          updateTransaction(transaction, {
            status: 'COMPLETED',
            completedAt: nowIso(),
          }),
          instruction,
        ),
        instruction,
        source: 'demo-only',
      };
    },

    async buyerRequestsRefund(transaction) {
      return {
        transaction: updateTransaction(transaction, {
          refundRequestedAt: nowIso(),
        }),
        source: 'demo-only',
      };
    },

    async emitRefundInstruction(transaction) {
      if (hasPartnerConfig(config)) {
        try {
          const result = await fetchJson(joinUrl(config.baseUrl, `/escrows/${transaction.id}/request-refund`), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-partner-id': config.partnerId,
              'x-api-key': config.apiKey,
              'Idempotency-Key': randomId('refund'),
            },
            body: JSON.stringify({
              provider: config.providerCode,
            }),
          });

          const instruction = normalizeInstructionResponse(result, 'backend', 'REFUND', transaction);
          return {
            transaction: attachInstruction(
              updateTransaction(transaction, { status: 'REFUND_PENDING' }),
              instruction,
            ),
            instruction,
            source: 'backend',
          };
        } catch (error) {
          const instruction = buildDemoInstruction('REFUND', transaction, 'PENDING');
          return {
            transaction: attachInstruction(updateTransaction(transaction, { status: 'REFUND_PENDING' }), instruction),
            instruction,
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      const instruction = buildDemoInstruction('REFUND', transaction, 'PENDING');
      return {
        transaction: attachInstruction(updateTransaction(transaction, { status: 'REFUND_PENDING' }), instruction),
        instruction,
        source: 'demo-only',
      };
    },

    async confirmRefund(transaction, instructionInput) {
      if (hasSandboxConfig(config) && hasPartnerConfig(config)) {
        try {
          const instruction =
            instructionInput ??
            transaction.instructions?.find((entry) => entry.type === 'REFUND') ??
            (await fetchLatestInstruction(config, transaction.id, 'REFUND'));

          const result = await fetchJson(
            joinUrl(config.baseUrl, `/admin/sandbox/psp/instructions/${instruction.id}/succeed`),
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.adminToken}`,
              },
              body: JSON.stringify({
                providerEventId: randomId('provider'),
                reason: 'Protected Pay Demo refund confirmation.',
              }),
            },
          );

          const normalizedInstruction = normalizeInstructionResponse(
            result,
            'sandbox',
            'REFUND',
            transaction,
          );

          return {
            transaction: attachInstruction(
              updateTransaction(transaction, {
                status: 'REFUNDED',
                completedAt: nowIso(),
              }),
              normalizedInstruction,
            ),
            instruction: normalizedInstruction,
            source: 'sandbox',
          };
        } catch (error) {
          const fallbackInstruction = buildDemoInstruction('REFUND', transaction, 'SUCCEEDED');
          return {
            transaction: attachInstruction(
              updateTransaction(transaction, {
                status: 'REFUNDED',
                completedAt: nowIso(),
              }),
              fallbackInstruction,
            ),
            instruction: fallbackInstruction,
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      const instruction = buildDemoInstruction('REFUND', transaction, 'SUCCEEDED');
      return {
        transaction: attachInstruction(
          updateTransaction(transaction, {
            status: 'REFUNDED',
            completedAt: nowIso(),
          }),
          instruction,
        ),
        instruction,
        source: 'demo-only',
      };
    },

    async openDispute(transaction, payload = {}) {
      if (hasPartnerConfig(config)) {
        try {
          const result = await fetchJson(joinUrl(config.baseUrl, `/escrows/${transaction.id}/open-dispute`), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-partner-id': config.partnerId,
              'x-api-key': config.apiKey,
            },
            body: JSON.stringify({
              category: payload.category || 'OTHER',
              reason: payload.reason || undefined,
              evidenceUrls: payload.evidenceUrls || undefined,
            }),
          });

          return {
            transaction: normalizeEscrowResponse(result, 'backend', config, transaction),
            source: 'backend',
          };
        } catch (error) {
          return {
            transaction: updateTransaction(transaction, { status: 'DISPUTE', disputedAt: nowIso() }),
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      return {
        transaction: updateTransaction(transaction, { status: 'DISPUTE', disputedAt: nowIso() }),
        source: 'demo-only',
      };
    },

    async resolveDispute(transaction, payload = {}) {
      if (hasPartnerConfig(config) && hasSandboxConfig(config)) {
        try {
          const result = await fetchJson(joinUrl(config.baseUrl, `/admin/escrows/${transaction.id}/resolve-dispute`), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${config.adminToken}`,
              'Idempotency-Key': randomId('resolve'),
            },
            body: JSON.stringify({
              partnerId: config.partnerId,
              resolution: payload.resolution || 'RELEASE',
              providerCode: payload.providerCode || config.providerCode,
              reason: payload.reason || undefined,
              decisionSummary: payload.decisionSummary || 'Protected Pay Demo dispute resolution.',
              decisionEvidenceUrls: payload.evidenceUrls || undefined,
            }),
          });

          const instruction = normalizeInstructionResponse(
            result,
            'backend',
            payload.resolution || 'RELEASE',
            transaction,
          );

          return {
            transaction: attachInstruction(
              updateTransaction(transaction, {
                status: payload.resolution === 'REFUND' ? 'REFUND_PENDING' : 'RELEASE_PENDING',
              }),
              instruction,
            ),
            instruction,
            source: 'backend',
          };
        } catch (error) {
          const type = payload.resolution === 'REFUND' ? 'REFUND' : 'RELEASE';
          const instruction = buildDemoInstruction(type, transaction, 'PENDING');
          return {
            transaction: attachInstruction(
              updateTransaction(transaction, {
                status: payload.resolution === 'REFUND' ? 'REFUND_PENDING' : 'RELEASE_PENDING',
              }),
              instruction,
            ),
            instruction,
            source: 'demo-only',
            warning: String(error?.message ?? error),
          };
        }
      }

      const type = payload.resolution === 'REFUND' ? 'REFUND' : 'RELEASE';
      const instruction = buildDemoInstruction(type, transaction, 'PENDING');
      return {
        transaction: attachInstruction(
          updateTransaction(transaction, {
            status: payload.resolution === 'REFUND' ? 'REFUND_PENDING' : 'RELEASE_PENDING',
          }),
          instruction,
        ),
        instruction,
        source: 'demo-only',
      };
    },
  };
}
