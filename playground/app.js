import { ArkheClient } from './arkhe-sdk.browser.js';
import {
  getEscrowStatusPublicLabel,
  getFulfillmentStatusPublicLabel,
  getPaymentInstructionStatusPublicLabel,
} from './status-labels.js';

const STORAGE_KEY = 'arkhe_validation_console_v1';
const DEFAULT_BASE_URL = 'http://localhost:3000/api/v1';
const DEMO_PARTNER_NAME = 'partner_demo_001';
const DEMO_PARTNER_CODE_PREFIX = 'partner-demo-001';
const DEMO_BUYER = 'buyer_demo_001';
const DEMO_SELLER = 'seller_demo_001';
const DEMO_EXTERNAL_REFERENCE_PREFIX = 'escrow_demo';
const DEMO_AMOUNT_MINOR = '25000';
const DEMO_CURRENCY = 'AOA';

const FLOW_BLUEPRINTS = {
  release: {
    title: 'Protected payment with release',
    description:
      'Create a demo partner, create an escrow, confirm funding, mark fulfillment, emit a release instruction, confirm payout and show the final receipt.',
    steps: [
      {
        id: 'create_partner',
        number: 1,
        title: 'Create demo partner',
        actor: 'Admin',
        action: 'Create demo partner',
        endpoint: 'POST /admin/partners',
        previous: 'No partner',
        next: 'Partner ready',
        eventType: 'partner.created',
        explanation: 'Creates the demo partner, API key and sandbox webhook endpoint.',
      },
      {
        id: 'create_escrow',
        number: 2,
        title: 'Create escrow',
        actor: 'Partner / Marketplace',
        action: 'Create escrow',
        endpoint: 'POST /escrows',
        previous: 'No escrow',
        next: 'PENDING_DEPOSIT',
        eventType: 'escrow.created',
        explanation: 'Creates the escrow and the initial deposit instruction.',
      },
      {
        id: 'confirm_funding',
        number: 3,
        title: 'Financial executor confirms funding',
        actor: 'Financial Executor',
        action: 'Confirm funding',
        endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
        previous: 'PENDING_DEPOSIT',
        next: 'FUNDS_SECURED',
        eventType: 'payment.deposit.confirmed',
        explanation: 'The executor confirms the deposit instruction. Arkhe records the confirmation and advances the escrow state.',
      },
      {
        id: 'mark_dispatched',
        number: 4,
        title: 'Fulfillment is marked as dispatched',
        actor: 'Partner / Marketplace',
        action: 'Mark dispatched',
        endpoint: 'POST /escrows/:id/mark-dispatched',
        previous: 'FUNDS_SECURED',
        next: 'DISPATCHED',
        eventType: 'fulfillment.dispatched',
        explanation: 'A commercial fulfillment update that does not move money.',
      },
      {
        id: 'mark_delivered',
        number: 5,
        title: 'Fulfillment is marked as delivered',
        actor: 'Partner / Marketplace',
        action: 'Mark delivered',
        endpoint: 'POST /escrows/:id/mark-delivered',
        previous: 'DISPATCHED',
        next: 'DELIVERED',
        eventType: 'fulfillment.delivered',
        explanation: 'Delivery is recorded, but release still depends on a financial instruction and executor confirmation.',
      },
      {
        id: 'request_release',
        number: 6,
        title: 'Arkhe emits release instruction',
        actor: 'Arkhe Engine',
        action: 'Emit release instruction',
        endpoint: 'POST /escrows/:id/request-release',
        previous: 'DELIVERED',
        next: 'RELEASE_PENDING',
        eventType: 'payment.release.requested',
        explanation: 'Arkhe Core emits a PaymentInstruction. PaymentInstruction is an auditable technical instruction, not money movement.',
      },
      {
        id: 'confirm_payout',
        number: 7,
        title: 'Financial executor confirms payout',
        actor: 'Financial Executor',
        action: 'Confirm payout',
        endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
        previous: 'RELEASE_PENDING',
        next: 'COMPLETED',
        eventType: 'payment.release.confirmed',
        explanation: 'The executor confirms the payout and Arkhe finalizes the escrow.',
      },
      {
        id: 'show_receipt',
        number: 8,
        title: 'Receipt, ledger and events are available',
        actor: 'Arkhe Engine',
        action: 'Render receipt',
        endpoint: 'GET /escrows/:id/ledger + GET /escrows/:id/payment-instructions',
        previous: 'COMPLETED',
        next: 'Receipt ready',
        eventType: 'receipt.ready',
        explanation: 'The console shows the final receipt and supporting technical trail.',
      },
    ],
  },
  refund: {
    title: 'Refund',
    description:
      'Create a demo partner, create an escrow, confirm funding, emit a refund instruction, confirm refund and show the final receipt.',
    steps: [
      {
        id: 'create_partner',
        number: 1,
        title: 'Create demo partner',
        actor: 'Admin',
        action: 'Create demo partner',
        endpoint: 'POST /admin/partners',
        previous: 'No partner',
        next: 'Partner ready',
        eventType: 'partner.created',
        explanation: 'Creates the demo partner, API key and sandbox webhook endpoint.',
      },
      {
        id: 'create_escrow',
        number: 2,
        title: 'Create escrow',
        actor: 'Partner / Marketplace',
        action: 'Create escrow',
        endpoint: 'POST /escrows',
        previous: 'No escrow',
        next: 'PENDING_DEPOSIT',
        eventType: 'escrow.created',
        explanation: 'Creates the escrow and the initial deposit instruction.',
      },
      {
        id: 'confirm_funding',
        number: 3,
        title: 'Financial executor confirms funding',
        actor: 'Financial Executor',
        action: 'Confirm funding',
        endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
        previous: 'PENDING_DEPOSIT',
        next: 'FUNDS_SECURED',
        eventType: 'payment.deposit.confirmed',
        explanation: 'The executor confirms the deposit instruction. Arkhe records the confirmation and advances the escrow state.',
      },
      {
        id: 'request_refund',
        number: 4,
        title: 'Arkhe emits refund instruction',
        actor: 'Arkhe Engine',
        action: 'Emit refund instruction',
        endpoint: 'POST /escrows/:id/request-refund',
        previous: 'FUNDS_SECURED',
        next: 'REFUND_PENDING',
        eventType: 'payment.refund.requested',
        explanation: 'Refund is still pending until the executor confirms execution.',
      },
      {
        id: 'confirm_refund',
        number: 5,
        title: 'Financial executor confirms refund',
        actor: 'Financial Executor',
        action: 'Confirm refund',
        endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
        previous: 'REFUND_PENDING',
        next: 'REFUNDED',
        eventType: 'payment.refund.confirmed',
        explanation: 'The executor confirms the refund and Arkhe finalizes the escrow.',
      },
      {
        id: 'show_receipt',
        number: 6,
        title: 'Receipt, ledger and events are available',
        actor: 'Arkhe Engine',
        action: 'Render receipt',
        endpoint: 'GET /escrows/:id/ledger + GET /escrows/:id/payment-instructions',
        previous: 'REFUNDED',
        next: 'Receipt ready',
        eventType: 'receipt.ready',
        explanation: 'The console shows the final receipt and supporting technical trail.',
      },
    ],
  },
  dispute: {
    title: 'Dispute',
    description:
      'Create a demo partner, create an escrow, confirm funding, open a dispute, resolve it to release or refund, confirm the executor action and show the final receipt.',
    steps: [
      {
        id: 'create_partner',
        number: 1,
        title: 'Create demo partner',
        actor: 'Admin',
        action: 'Create demo partner',
        endpoint: 'POST /admin/partners',
        previous: 'No partner',
        next: 'Partner ready',
        eventType: 'partner.created',
        explanation: 'Creates the demo partner, API key and sandbox webhook endpoint.',
      },
      {
        id: 'create_escrow',
        number: 2,
        title: 'Create escrow',
        actor: 'Partner / Marketplace',
        action: 'Create escrow',
        endpoint: 'POST /escrows',
        previous: 'No escrow',
        next: 'PENDING_DEPOSIT',
        eventType: 'escrow.created',
        explanation: 'Creates the escrow and the initial deposit instruction.',
      },
      {
        id: 'confirm_funding',
        number: 3,
        title: 'Financial executor confirms funding',
        actor: 'Financial Executor',
        action: 'Confirm funding',
        endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
        previous: 'PENDING_DEPOSIT',
        next: 'FUNDS_SECURED',
        eventType: 'payment.deposit.confirmed',
        explanation: 'The executor confirms the deposit instruction. Arkhe records the confirmation and advances the escrow state.',
      },
      {
        id: 'open_dispute',
        number: 4,
        title: 'Open dispute',
        actor: 'Partner / Marketplace',
        action: 'Open dispute',
        endpoint: 'POST /escrows/:id/open-dispute',
        previous: 'FUNDS_SECURED',
        next: 'DISPUTE',
        eventType: 'dispute.opened',
        explanation: 'The escrow enters a disputed state while the commercial outcome is reviewed.',
      },
      {
        id: 'show_disputed_state',
        number: 5,
        title: 'Show disputed state',
        actor: 'Arkhe Engine',
        action: 'Render disputed state',
        endpoint: 'GET /escrows/:id',
        previous: 'DISPUTE',
        next: 'DISPUTED',
        eventType: 'dispute.reviewed',
        explanation: 'The console shows that the dispute is open and no financial movement is final yet.',
      },
      {
        id: 'resolve_dispute',
        number: 6,
        title: 'Resolve dispute to release or refund',
        actor: 'Admin / Resolver',
        action: 'Resolve dispute',
        endpoint: 'POST /admin/escrows/:id/resolve-dispute',
        previous: 'DISPUTE',
        next: 'RELEASE_PENDING or REFUND_PENDING',
        eventType: 'dispute.resolved',
        explanation: 'The resolver chooses release or refund. Arkhe emits the matching PaymentInstruction.',
      },
      {
        id: 'confirm_resolution',
        number: 7,
        title: 'Financial executor confirms payout or refund',
        actor: 'Financial Executor',
        action: 'Confirm instruction',
        endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
        previous: 'RELEASE_PENDING or REFUND_PENDING',
        next: 'COMPLETED or REFUNDED',
        eventType: 'dispute.closed',
        explanation: 'The executor confirms the chosen outcome and Arkhe finalizes the escrow.',
      },
      {
        id: 'show_receipt',
        number: 8,
        title: 'Receipt, ledger and events are available',
        actor: 'Arkhe Engine',
        action: 'Render receipt',
        endpoint: 'GET /escrows/:id/ledger + GET /escrows/:id/payment-instructions',
        previous: 'COMPLETED or REFUNDED',
        next: 'Receipt ready',
        eventType: 'receipt.ready',
        explanation: 'The console shows the final receipt and supporting technical trail.',
      },
    ],
  },
};

const DEMO_PARTNER_TEMPLATE = {
  name: DEMO_PARTNER_NAME,
  webhookUrl: '',
  allowedIps: ['127.0.0.1'],
  scopes: ['escrows:create', 'escrows:read', 'escrows:transition'],
  requestSignatureRequired: false,
  defaultProviderCode: 'SANDBOX_PSP',
};

const el = {
  scalarLink: document.getElementById('scalarLink'),
  swaggerLink: document.getElementById('swaggerLink'),
  partnerGuideLink: document.getElementById('partnerGuideLink'),
  statusModelLink: document.getElementById('statusModelLink'),
  productBoundariesLink: document.getElementById('productBoundariesLink'),
  flowMapLink: document.getElementById('flowMapLink'),
  protectedPayDemoLink: document.getElementById('protectedPayDemoLink'),
  resetDemoBtn: document.getElementById('resetDemoBtn'),
  guidedModeBtn: document.getElementById('guidedModeBtn'),
  advancedModeBtn: document.getElementById('advancedModeBtn'),
  runNextStepBtn: document.getElementById('runNextStepBtn'),
  runSelectedStepBtn: document.getElementById('runSelectedStepBtn'),
  flowNarrative: document.getElementById('flowNarrative'),
  flowTitle: document.getElementById('flowTitle'),
  flowDescription: document.getElementById('flowDescription'),
  currentStepCounter: document.getElementById('currentStepCounter'),
  currentStepStatus: document.getElementById('currentStepStatus'),
  flowSteps: document.getElementById('flowSteps'),
  actorCards: document.getElementById('actorCards'),
  stateCards: document.getElementById('stateCards'),
  timelineList: document.getElementById('timelineList'),
  receiptPanel: document.getElementById('receiptPanel'),
  guidedArea: document.getElementById('guidedArea'),
  advancedArea: document.getElementById('advancedArea'),
  flowPills: Array.from(document.querySelectorAll('.flow-pill')),
  baseUrl: document.getElementById('baseUrl'),
  partnerId: document.getElementById('partnerId'),
  apiKey: document.getElementById('apiKey'),
  adminToken: document.getElementById('adminToken'),
  adminUsername: document.getElementById('adminUsername'),
  adminPassword: document.getElementById('adminPassword'),
  adminMfaCode: document.getElementById('adminMfaCode'),
  btnAdminLogin: document.getElementById('btnAdminLogin'),
  internalOpsKey: document.getElementById('internalOpsKey'),
  saveClient: document.getElementById('saveClient'),
  btnBootstrapDemo: document.getElementById('btnBootstrapDemo'),
  btnForceRefresh: document.getElementById('btnForceRefresh'),
  amountMinor: document.getElementById('amountMinor'),
  currency: document.getElementById('currency'),
  buyerReference: document.getElementById('buyerReference'),
  sellerReference: document.getElementById('sellerReference'),
  description: document.getElementById('description'),
  escrowStrategy: document.getElementById('escrowStrategy'),
  physicalOtpConfig: document.getElementById('physicalOtpConfig'),
  deliveryOtpCode: document.getElementById('deliveryOtpCode'),
  deliveryOtpExpiryMinutes: document.getElementById('deliveryOtpExpiryMinutes'),
  currentEscrowId: document.getElementById('currentEscrowId'),
  disputeResolution: document.getElementById('disputeResolution'),
  disputeCategory: document.getElementById('disputeCategory'),
  disputeReason: document.getElementById('disputeReason'),
  disputeEvidenceUrls: document.getElementById('disputeEvidenceUrls'),
  disputeDecisionSummary: document.getElementById('disputeDecisionSummary'),
  disputeDecisionEvidenceUrls: document.getElementById('disputeDecisionEvidenceUrls'),
  disputeProviderCode: document.getElementById('disputeProviderCode'),
  createEscrowForm: document.getElementById('createEscrowForm'),
  sandboxInstructionType: document.getElementById('sandboxInstructionType'),
  sandboxInstructionAction: document.getElementById('sandboxInstructionAction'),
  btnClearLogs: document.getElementById('btnClearLogs'),
  btnSimDeposit: document.getElementById('btnSimDeposit'),
  btnMarkDispatched: document.getElementById('btnMarkDispatched'),
  btnMarkDelivered: document.getElementById('btnMarkDelivered'),
  btnRequestRelease: document.getElementById('btnRequestRelease'),
  btnSimRelease: document.getElementById('btnSimRelease'),
  btnRequestRefund: document.getElementById('btnRequestRefund'),
  btnSimRefund: document.getElementById('btnSimRefund'),
  btnOpenDispute: document.getElementById('btnOpenDispute'),
  btnResolveDispute: document.getElementById('btnResolveDispute'),
  btnResetDeliveryOtpLock: document.getElementById('btnResetDeliveryOtpLock'),
  btnSimulateSandbox: document.getElementById('btnSimulateSandbox'),
  logs: document.getElementById('logs'),
  paymentInstructionRows: document.getElementById('paymentInstructionRows'),
  paymentInstructionCount: document.getElementById('paymentInstructionCount'),
  selectedInstructionBadge: document.getElementById('selectedInstructionBadge'),
  instructionDetailId: document.getElementById('instructionDetailId'),
  instructionDetailTypeStatus: document.getElementById('instructionDetailTypeStatus'),
  instructionDetailProvider: document.getElementById('instructionDetailProvider'),
  instructionDetailProviderRef: document.getElementById('instructionDetailProviderRef'),
  instructionDetailIdempotency: document.getElementById('instructionDetailIdempotency'),
  instructionDetailAmount: document.getElementById('instructionDetailAmount'),
  instructionDetailCurrency: document.getElementById('instructionDetailCurrency'),
  instructionDetailFailure: document.getElementById('instructionDetailFailure'),
  ledgerRows: document.getElementById('ledgerRows'),
  opsStatusBadge: document.getElementById('opsStatusBadge'),
  opsDashboardCards: document.getElementById('opsDashboardCards'),
  opsAlertsList: document.getElementById('opsAlertsList'),
  opsMetrics: document.getElementById('opsMetrics'),
  outboxDeadLetterList: document.getElementById('outboxDeadLetterList'),
  inboxDeadLetterList: document.getElementById('inboxDeadLetterList'),
  reconciliationSummary: document.getElementById('reconciliationSummary'),
  reconciliationRunsList: document.getElementById('reconciliationRunsList'),
  reconciliationItemsList: document.getElementById('reconciliationItemsList'),
  demoWebhookList: document.getElementById('demoWebhookList'),
  btnRefreshOps: document.getElementById('btnRefreshOps'),
  btnRefreshOutbox: document.getElementById('btnRefreshOutbox'),
  btnRefreshInbox: document.getElementById('btnRefreshInbox'),
  btnRefreshRecon: document.getElementById('btnRefreshRecon'),
  btnRefreshDemoWebhooks: document.getElementById('btnRefreshDemoWebhooks'),
  requestViewer: document.getElementById('requestViewer'),
  responseViewer: document.getElementById('responseViewer'),
};

const appState = {
  mode: 'guided',
  flow: 'release',
  currentStepIndex: 0,
  selectedStepIndex: 0,
  selectedInstructionId: null,
  partner: null,
  escrow: null,
  paymentInstructions: [],
  ledger: [],
  events: [],
  receipt: null,
  lastRequest: null,
  lastResponse: null,
};

let client = null;
let pollingTimer = null;
let latestInstructions = [];
let latestLedgerIds = new Set();
let autoBootstrapStarted = false;
let lastOpsSnapshotAt = 0;
let opsRefreshPausedUntilMs = 0;
let logDedupeCache = new Map();

function nowIso() {
  return new Date().toISOString();
}

function randomId(prefix = 'evt') {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }

  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function buildDemoPartnerCode() {
  return `${DEMO_PARTNER_CODE_PREFIX}-${Date.now().toString(36)}`;
}

function buildDemoExternalReference() {
  return `${DEMO_EXTERNAL_REFERENCE_PREFIX}_${Date.now().toString(36)}`;
}

function safeJson(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value ?? '');
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}

function setText(node, value) {
  if (node) {
    node.textContent = value ?? '-';
  }
}

function isEnabled(value, defaultValue = false) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return defaultValue;
  }

  return ['true', '1', 'yes', 'y', 'on'].includes(String(value).trim().toLowerCase());
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveConfig(cfg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

function readUrlConfig() {
  const params = new URLSearchParams(window.location.search);
  return {
    baseUrl: params.get('baseUrl') ?? undefined,
    partnerId: params.get('partnerId') ?? undefined,
    apiKey: params.get('apiKey') ?? undefined,
    adminToken: params.get('adminToken') ?? undefined,
    internalOpsKey: params.get('internalOpsKey') ?? undefined,
    mode: params.get('mode') ?? undefined,
    flow: params.get('flow') ?? undefined,
    autoBootstrap: isEnabled(params.get('autoBootstrap'), false),
  };
}

function mergeDefinedConfig(...sources) {
  return sources.reduce((acc, source) => {
    if (!source) return acc;

    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        acc[key] = value;
      }
    }

    return acc;
  }, {});
}

function applyConfigToInputs(cfg) {
  el.baseUrl.value = cfg.baseUrl ?? '';
  el.partnerId.value = cfg.partnerId ?? '';
  el.apiKey.value = cfg.apiKey ?? '';
  el.adminToken.value = cfg.adminToken ?? '';
  el.internalOpsKey.value = cfg.internalOpsKey ?? '';
  appState.mode = cfg.mode === 'advanced' ? 'advanced' : 'guided';
  appState.flow = cfg.flow in FLOW_BLUEPRINTS ? cfg.flow : 'release';
}

function persistCurrentConfig(extra = {}) {
  saveConfig(
    mergeDefinedConfig(
      {
        baseUrl: el.baseUrl.value.trim(),
        partnerId: el.partnerId.value.trim(),
        apiKey: el.apiKey.value.trim(),
        adminToken: el.adminToken.value.trim(),
        internalOpsKey: el.internalOpsKey.value.trim(),
        mode: appState.mode,
        flow: appState.flow,
      },
      extra,
    ),
  );
  updateLinks();
}

function updateLinks() {
  const baseUrl = getBaseUrl();
  const normalized = baseUrl.replace(/\/+$/g, '');
  el.scalarLink.href = `${normalized}/reference`;
  el.swaggerLink.href = `${normalized}/docs`;
  el.flowMapLink.href = '../docs/integration/webhooks.html';
  el.protectedPayDemoLink.href = '../pwa/';
}

function getBaseUrl() {
  return el.baseUrl.value.trim() || DEFAULT_BASE_URL;
}

function initClientFromInputs() {
  client = new ArkheClient({
    baseUrl: getBaseUrl(),
    partnerId: el.partnerId.value.trim(),
    apiKey: el.apiKey.value.trim(),
    adminToken: el.adminToken.value.trim() || undefined,
  });

  log('Client initialized.', {
    baseUrl: getBaseUrl(),
    partnerId: el.partnerId.value.trim() ? 'set' : 'missing',
    apiKey: el.apiKey.value.trim() ? 'set' : 'missing',
    adminToken: el.adminToken.value.trim() ? 'set' : 'missing',
  });

  updateActionButtons();
  updateLinks();
  return client;
}

function log(message, extra) {
  const line = `[${nowIso()}] ${message}${extra !== undefined ? ` ${safeJson(extra)}` : ''}`;
  el.logs.textContent += `${line}\n`;
  el.logs.scrollTop = el.logs.scrollHeight;
}

function logThrottled(message, extra, ttlMs = 30000) {
  const fingerprint = `${message}::${safeJson(extra)}`;
  const now = Date.now();
  const lastLoggedAt = logDedupeCache.get(fingerprint) ?? 0;
  if (now - lastLoggedAt < ttlMs) return;
  logDedupeCache.set(fingerprint, now);
  log(message, extra);
}

function getErrorStatusCode(errorLike) {
  if (!errorLike || typeof errorLike !== 'object') return null;
  return errorLike.statusCode ?? errorLike.status ?? null;
}

function isAuthRelatedError(errorLike) {
  const code = getErrorStatusCode(errorLike);
  const message = String(errorLike?.message ?? '').toLowerCase();
  return code === 401 || code === 403 || message.includes('admin token') || message.includes('authorization');
}

function getCurrentStrategy() {
  return appState.escrow?.escrowStrategy ?? el.escrowStrategy.value ?? 'STANDARD';
}

function parseCommaSeparatedUrls(rawValue) {
  if (!rawValue.trim()) return undefined;
  const values = rawValue
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return values.length ? values : undefined;
}

function getLatestInstructionFromCache(type) {
  const filtered = latestInstructions.filter((instruction) => instruction.type === type);
  return filtered.length ? filtered[filtered.length - 1] : null;
}

function getLatestInstructionOfTypes(types) {
  const filtered = latestInstructions.filter((instruction) => types.includes(instruction.type));
  return filtered.length ? filtered[filtered.length - 1] : null;
}

function getPaymentInstructionLaneLabel() {
  const labels = ['DEPOSIT', 'RELEASE', 'REFUND']
    .map((type) => {
      const latest = getLatestInstructionFromCache(type);
      if (!latest) return null;
      return `${type}: ${getPaymentInstructionStatusPublicLabel(latest.status)}`;
    })
    .filter(Boolean);

  return labels.length ? labels.join(' · ') : 'No instructions yet';
}

function getFulfillmentProjection(status) {
  switch (status) {
    case 'PENDING_DEPOSIT':
      return 'NOT_STARTED';
    case 'FUNDS_SECURED':
      return 'ORDER_CREATED';
    case 'DISPATCHED':
      return 'DISPATCHED';
    case 'DELIVERED':
      return 'DELIVERED';
    case 'RELEASE_PENDING':
      return 'DELIVERED';
    case 'COMPLETED':
      return 'BUYER_ACCEPTED';
    case 'REFUND_PENDING':
      return 'DELIVERED';
    case 'REFUNDED':
      return 'FULFILLMENT_FAILED';
    case 'DISPUTE':
      return 'FULFILLMENT_FAILED';
    case 'MANUAL_REVIEW':
      return 'NOT_APPLICABLE';
    default:
      return 'NOT_STARTED';
  }
}

function buildEscrowPath() {
  const flow = appState.flow;
  if (flow === 'refund') {
    return 'PENDING_DEPOSIT -> FUNDS_SECURED -> REFUND_PENDING -> REFUNDED';
  }
  if (flow === 'dispute') {
    const resolution = el.disputeResolution.value === 'REFUND' ? 'REFUND_PENDING -> REFUNDED' : 'RELEASE_PENDING -> COMPLETED';
    return `PENDING_DEPOSIT -> FUNDS_SECURED -> DISPUTE -> ${resolution}`;
  }
  return 'PENDING_DEPOSIT -> FUNDS_SECURED -> DISPATCHED -> DELIVERED -> RELEASE_PENDING -> COMPLETED';
}

function buildFulfillmentPath() {
  return 'ORDER_CREATED -> DISPATCHED -> DELIVERED -> BUYER_ACCEPTED';
}

function buildInstructionPath() {
  return 'PENDING -> PROCESSING -> SUCCEEDED';
}

function recordAction(request, executor) {
  appState.lastRequest = {
    ...request,
    at: nowIso(),
  };
  renderRequestResponse();

  return Promise.resolve()
    .then(() => executor())
    .then((response) => {
      appState.lastResponse = {
        ok: true,
        at: nowIso(),
        response,
      };
      renderRequestResponse();
      return response;
    })
    .catch((error) => {
      appState.lastResponse = {
        ok: false,
        at: nowIso(),
        statusCode: error?.statusCode ?? null,
        code: error?.code ?? null,
        message: String(error?.message ?? error),
      };
      renderRequestResponse();
      throw error;
    });
}

function addTimelineEvent(event) {
  appState.events.push({
    id: randomId('timeline'),
    timestamp: nowIso(),
    source: 'demo timeline',
    ...event,
  });
  renderTimeline();
}

function buildReceipt() {
  if (!appState.escrow) {
    appState.receipt = null;
    return;
  }

  const depositInstruction = getLatestInstructionFromCache('DEPOSIT');
  const releaseInstruction = getLatestInstructionFromCache('RELEASE');
  const refundInstruction = getLatestInstructionFromCache('REFUND');
  const finalInstruction =
    finalStatus === 'REFUNDED'
      ? refundInstruction ?? releaseInstruction ?? null
      : finalStatus === 'COMPLETED'
        ? releaseInstruction ?? refundInstruction ?? null
        : releaseInstruction ?? refundInstruction ?? null;
  const finalStatus = appState.escrow.status;
  const completedAt = ['COMPLETED', 'REFUNDED'].includes(finalStatus) ? appState.escrow.updatedAt ?? nowIso() : null;

  appState.receipt = {
    escrowId: appState.escrow.id,
    partnerId: appState.partner?.id ?? (el.partnerId.value.trim() || '-'),
    buyerReference: appState.escrow.buyerReference ?? DEMO_BUYER,
    sellerReference: appState.escrow.sellerReference ?? DEMO_SELLER,
    amountMinor: appState.escrow.amountMinor ?? DEMO_AMOUNT_MINOR,
    currency: appState.escrow.currency ?? DEMO_CURRENCY,
    finalEscrowStatus: finalStatus,
    fundingConfirmationReference: depositInstruction?.providerReference ?? depositInstruction?.id ?? '-',
    releaseRefundInstructionReference: finalInstruction?.providerReference ?? finalInstruction?.id ?? '-',
    executorConfirmationReference: finalInstruction?.providerReference ?? finalInstruction?.id ?? '-',
    createdAt: appState.escrow.createdAt ?? '-',
    completedAt,
    refundedAt: finalStatus === 'REFUNDED' ? completedAt : null,
    statements: [
      'Financial movement executed by authorized financial executor',
      'Arkhe Core orchestrated state, instructions, events and audit trail',
    ],
  };
}

function renderMode() {
  const guided = appState.mode === 'guided';
  el.guidedArea.classList.toggle('hidden', !guided);
  el.advancedArea.classList.toggle('hidden', guided);
  el.guidedModeBtn.classList.toggle('mode-active', guided);
  el.advancedModeBtn.classList.toggle('mode-active', !guided);
}

function renderFlowTabs() {
  for (const button of el.flowPills) {
    const isActive = button.dataset.flow === appState.flow;
    button.classList.toggle('flow-active', isActive);
    button.classList.toggle('border-cyan-500/30', isActive);
    button.classList.toggle('bg-cyan-500/10', isActive);
    button.classList.toggle('text-cyan-100', isActive);
    button.classList.toggle('border-slate-700', !isActive);
    button.classList.toggle('bg-slate-950', !isActive);
    button.classList.toggle('text-slate-300', !isActive);
  }
}

function renderFlowHeader() {
  const blueprint = FLOW_BLUEPRINTS[appState.flow];
  el.flowTitle.textContent = blueprint.title;
  el.flowDescription.textContent = blueprint.description;
  el.flowNarrative.textContent = blueprint.description;
  el.currentStepCounter.textContent = `${Math.min(appState.currentStepIndex + 1, blueprint.steps.length)} / ${blueprint.steps.length}`;
  const currentStep = blueprint.steps[appState.currentStepIndex];
  el.currentStepStatus.textContent = currentStep ? `${currentStep.actor} | ${currentStep.action}` : 'Flow complete';
}

function renderFlowSteps() {
  const blueprint = FLOW_BLUEPRINTS[appState.flow];
  el.flowSteps.innerHTML = '';

  blueprint.steps.forEach((step, index) => {
    const selected = index === appState.selectedStepIndex;
    const isCurrent = index === appState.currentStepIndex;
    const isDone = index < appState.currentStepIndex;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = [
      'w-full rounded-2xl border p-4 text-left transition',
      selected ? 'border-cyan-500/40 bg-cyan-500/8' : 'border-slate-800 bg-slate-950/60 hover:border-slate-600',
      isDone ? 'opacity-85' : '',
    ].join(' ');
    card.innerHTML = `
      <div class="flex items-start justify-between gap-4">
        <div>
          <div class="text-[11px] uppercase tracking-[0.24em] text-slate-500">Step ${step.number}</div>
          <div class="mt-1 text-sm font-semibold text-white">${escapeHtml(step.title)}</div>
          <div class="mt-2 text-xs text-slate-300">${escapeHtml(step.explanation)}</div>
        </div>
        <span class="rounded-full border px-2 py-1 text-[10px] font-semibold ${
          isDone ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : isCurrent ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-100' : 'border-slate-700 bg-slate-900 text-slate-300'
        }">${isDone ? 'Done' : isCurrent ? 'Current' : 'Next'}</span>
      </div>
      <div class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300">
          <div class="text-slate-500">Actor</div>
          <div class="mt-1 text-slate-100">${escapeHtml(step.actor)}</div>
        </div>
        <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300">
          <div class="text-slate-500">Action</div>
          <div class="mt-1 text-slate-100">${escapeHtml(step.action)}</div>
        </div>
        <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300">
          <div class="text-slate-500">Current status</div>
          <div class="mt-1 text-slate-100">${escapeHtml(step.previous)}</div>
        </div>
        <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300">
          <div class="text-slate-500">Expected next status</div>
          <div class="mt-1 text-slate-100">${escapeHtml(step.next)}</div>
        </div>
        <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300 md:col-span-2">
          <div class="text-slate-500">Endpoint</div>
          <div class="mt-1 font-mono text-slate-100">${escapeHtml(step.endpoint)}</div>
        </div>
        <div class="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300 md:col-span-2">
          <div class="text-slate-500">Expected event</div>
          <div class="mt-1 text-slate-100">${escapeHtml(step.eventType)}</div>
        </div>
      </div>
      <div class="mt-4 flex items-center justify-between gap-3">
        <div class="text-[11px] text-slate-500">${selected ? 'Selected step' : 'Click to select this step'}</div>
        <button type="button" data-step-index="${index}" class="rounded-full border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400">Run this step</button>
      </div>
    `;
    card.addEventListener('click', () => {
      appState.selectedStepIndex = index;
      renderAll();
    });
    card.querySelector('button[data-step-index]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      appState.selectedStepIndex = index;
      void runSelectedStep();
    });
    el.flowSteps.appendChild(card);
  });
}

function renderActorCards() {
  const escrow = appState.escrow;
  const instructions = latestInstructions;
  const latestRelease = getLatestInstructionFromCache('RELEASE');
  const latestRefund = getLatestInstructionFromCache('REFUND');
  const latestDeposit = getLatestInstructionFromCache('DEPOSIT');

  const cards = [
    {
      title: 'Partner / Marketplace',
      rows: [
        ['Partner', appState.partner?.name ?? DEMO_PARTNER_NAME],
        ['Partner ID', appState.partner?.id ?? (el.partnerId.value.trim() || '-')],
        ['Buyer reference', escrow?.buyerReference ?? DEMO_BUYER],
        ['Seller reference', escrow?.sellerReference ?? DEMO_SELLER],
        ['Amount', `${escrow?.amountMinor ?? DEMO_AMOUNT_MINOR} ${escrow?.currency ?? DEMO_CURRENCY}`],
        ['Current status', getEscrowStatusPublicLabel(escrow?.status)],
        ['Next integration action', escrow?.status === 'PENDING_DEPOSIT' ? 'Wait for executor funding confirmation' : 'Follow the guided next step'],
      ],
    },
    {
      title: 'Buyer & Seller',
      rows: [
        ['Buyer', 'Started a protected payment journey'],
        ['Seller', 'Waits for secured funds before release'],
        ['Seller action', 'Can mark dispatched or delivered'],
        ['Buyer action', 'Can confirm delivery or open dispute'],
        ['Settlement note', 'Fulfillment does not settle funds automatically'],
      ],
    },
    {
      title: 'Financial Executor Operator',
      rows: [
        ['Funding confirmation', latestDeposit?.status ?? '-'],
        ['Payout confirmation', latestRelease?.status ?? '-'],
        ['Refund confirmation', latestRefund?.status ?? '-'],
        ['Provider reference', latestRelease?.providerReference ?? latestRefund?.providerReference ?? latestDeposit?.providerReference ?? '-'],
        ['Executor role', 'Performs and confirms money movement'],
      ],
    },
    {
      title: 'Arkhe Engine',
      rows: [
        ['Escrow status', getEscrowStatusPublicLabel(escrow?.status)],
        ['Fulfillment projection', getFulfillmentStatusPublicLabel(getFulfillmentProjection(escrow?.status))],
        ['PaymentInstruction status', getPaymentInstructionLaneLabel()],
        ['Event count', String(appState.events.length)],
        ['Ledger entries', String(appState.ledger.length)],
        ['Audit hint', 'State changes and instruction records are traceable'],
        ['Idempotency key', instructions[instructions.length - 1]?.idempotencyKey ?? '-'],
      ],
    },
  ];

  el.actorCards.innerHTML = cards
    .map(
      (card) => `
        <div class="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          <div class="text-sm font-semibold text-white">${escapeHtml(card.title)}</div>
          <div class="mt-3 space-y-2">
            ${card.rows
              .map(
                ([label, value]) => `
                  <div class="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs">
                    <div class="text-slate-500">${escapeHtml(label)}</div>
                    <div class="mt-1 text-slate-100">${escapeHtml(value)}</div>
                  </div>
                `,
              )
              .join('')}
          </div>
        </div>
      `,
    )
    .join('');
}

function renderStateCards() {
  const escrow = appState.escrow;
  const flow = appState.flow;
  const resolution = el.disputeResolution.value;
  const escrowPath = buildEscrowPath();
  const fulfillmentPath = buildFulfillmentPath();
  const instructionPath = buildInstructionPath();

  el.stateCards.innerHTML = `
    <div class="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
      <div class="text-xs uppercase tracking-[0.24em] text-slate-500">Escrow Lifecycle</div>
      <div class="mt-2 text-sm text-slate-200">${escapeHtml(escrowPath)}</div>
      <div class="mt-3 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
        Current status: <span class="text-slate-100">${escapeHtml(getEscrowStatusPublicLabel(escrow?.status))}</span>
      </div>
      <div class="mt-2 text-[11px] text-slate-500">Flow: ${escapeHtml(flow)} | Resolution: ${escapeHtml(resolution)}</div>
    </div>
    <div class="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
      <div class="text-xs uppercase tracking-[0.24em] text-slate-500">Fulfillment / Condition</div>
      <div class="mt-2 text-sm text-slate-200">${escapeHtml(fulfillmentPath)}</div>
      <div class="mt-3 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
        Current projection: <span class="text-slate-100">${escapeHtml(getFulfillmentStatusPublicLabel(getFulfillmentProjection(escrow?.status)))}</span>
      </div>
      <div class="mt-2 text-[11px] text-slate-500">Fulfillment events do not settle funds automatically.</div>
    </div>
    <div class="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
      <div class="text-xs uppercase tracking-[0.24em] text-slate-500">PaymentInstruction</div>
      <div class="mt-2 text-sm text-slate-200">${escapeHtml(instructionPath)}</div>
      <div class="mt-3 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
        Latest lane status: <span class="text-slate-100">${escapeHtml(getPaymentInstructionLaneLabel())}</span>
      </div>
      <div class="mt-2 text-[11px] text-slate-500">Arkhe emits auditable technical instructions. The executor confirms execution.</div>
    </div>
  `;
}

function formatShortTime(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

function renderTimeline() {
  if (!appState.events.length) {
    el.timelineList.innerHTML = '<div class="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-sm text-slate-400">No demo events yet.</div>';
    return;
  }

  el.timelineList.innerHTML = appState.events
    .slice()
    .reverse()
    .map(
      (event) => `
        <div class="relative rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          <div class="absolute left-4 top-4 h-3 w-3 rounded-full bg-cyan-400 timeline-dot"></div>
          <div class="ml-6 flex items-start justify-between gap-4">
            <div>
              <div class="text-[11px] text-slate-500">${escapeHtml(formatShortTime(event.timestamp))} | ${escapeHtml(event.source ?? 'demo timeline')}</div>
              <div class="mt-1 text-sm font-semibold text-white">${escapeHtml(event.eventType ?? 'event')}</div>
              <div class="mt-2 text-xs text-slate-300">${escapeHtml(event.description ?? '')}</div>
              <div class="mt-2 flex flex-wrap gap-2 text-[11px]">
                <span class="rounded-full border border-slate-700 bg-slate-950 px-2 py-1 text-slate-300">Actor: ${escapeHtml(event.actor ?? '-')}</span>
                <span class="rounded-full border border-slate-700 bg-slate-950 px-2 py-1 text-slate-300">Related status: ${escapeHtml(event.relatedStatus ?? '-')}</span>
                <span class="rounded-full border border-slate-700 bg-slate-950 px-2 py-1 text-slate-300">Instruction ID: ${escapeHtml(event.instructionId ?? '-')}</span>
              </div>
            </div>
          </div>
        </div>
      `,
    )
    .join('');
}

function renderReceipt() {
  if (!appState.receipt) {
    el.receiptPanel.innerHTML = '<p class="text-slate-400">Receipt appears when the selected flow reaches its terminal state.</p>';
    return;
  }

  const receipt = appState.receipt;
  el.receiptPanel.innerHTML = `
    <div class="space-y-3">
      <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
        <div class="text-[11px] text-slate-500">Escrow ID</div>
        <div class="mt-1 break-all font-mono text-sm text-slate-100">${escapeHtml(receipt.escrowId)}</div>
      </div>
      <div class="grid grid-cols-2 gap-3 text-xs">
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Partner ID</div>
          <div class="mt-1 break-all text-slate-100">${escapeHtml(receipt.partnerId)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Final status</div>
          <div class="mt-1 text-slate-100">${escapeHtml(receipt.finalEscrowStatus)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Buyer reference</div>
          <div class="mt-1 text-slate-100">${escapeHtml(receipt.buyerReference)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Seller reference</div>
          <div class="mt-1 text-slate-100">${escapeHtml(receipt.sellerReference)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Amount</div>
          <div class="mt-1 text-slate-100">${escapeHtml(receipt.amountMinor)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Currency</div>
          <div class="mt-1 text-slate-100">${escapeHtml(receipt.currency)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Funding confirmation ref</div>
          <div class="mt-1 break-all font-mono text-slate-100">${escapeHtml(receipt.fundingConfirmationReference)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Release / refund instruction ref</div>
          <div class="mt-1 break-all font-mono text-slate-100">${escapeHtml(receipt.releaseRefundInstructionReference)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Executor confirmation ref</div>
          <div class="mt-1 break-all font-mono text-slate-100">${escapeHtml(receipt.executorConfirmationReference)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Created at</div>
          <div class="mt-1 text-slate-100">${escapeHtml(receipt.createdAt)}</div>
        </div>
        <div class="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
          <div class="text-slate-500">Completed / refunded at</div>
          <div class="mt-1 text-slate-100">${escapeHtml(receipt.completedAt ?? receipt.refundedAt ?? '-')}</div>
        </div>
      </div>
      <div class="rounded-2xl border border-cyan-500/20 bg-cyan-500/8 p-3 text-xs text-cyan-50">
        <div>${escapeHtml(receipt.statements[0])}</div>
        <div class="mt-1">${escapeHtml(receipt.statements[1])}</div>
      </div>
    </div>
  `;
}

function renderRequestResponse() {
  el.requestViewer.textContent = appState.lastRequest ? safeJson(appState.lastRequest) : '-';
  el.responseViewer.textContent = appState.lastResponse ? safeJson(appState.lastResponse) : '-';
}

function renderPaymentInstructions(instructions) {
  latestInstructions = instructions ?? [];
  el.paymentInstructionCount.textContent = String(latestInstructions.length);
  el.paymentInstructionRows.innerHTML = '';

  if (!latestInstructions.length) {
    appState.selectedInstructionId = null;
    el.paymentInstructionRows.innerHTML = '<div class="px-3 py-4 text-xs text-slate-500">No payment instructions yet.</div>';
    renderSelectedInstructionDetails();
    return;
  }

  const selected = latestInstructions.find((instruction) => instruction.id === appState.selectedInstructionId) ?? latestInstructions[latestInstructions.length - 1];

  for (const instruction of latestInstructions) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'block w-full border-b border-slate-800 px-3 py-3 text-left transition hover:bg-slate-900/60';
    row.innerHTML = `
      <div class="flex items-start justify-between gap-3">
        <div>
          <div class="text-xs font-medium text-slate-100">${escapeHtml(instruction.type)}</div>
          <div class="mt-1 text-[11px] text-slate-500">${escapeHtml(instruction.id)}</div>
        </div>
        <span class="rounded-full border px-2 py-1 text-[10px] font-semibold ${
          instruction.status === 'SUCCEEDED'
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
            : instruction.status === 'FAILED'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              : instruction.status === 'PROCESSING'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300'
        }">${escapeHtml(instruction.status)}</span>
      </div>
      <div class="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-400">
        <div>Provider: <span class="text-slate-200">${escapeHtml(instruction.providerCode ?? '-')}</span></div>
        <div class="text-right">Amount: <span class="text-slate-200">${escapeHtml(String(instruction.amountMinor ?? '-'))}</span></div>
      </div>
    `;
    row.addEventListener('click', () => {
      appState.selectedInstructionId = instruction.id;
      renderPaymentInstructions(latestInstructions);
      renderSelectedInstructionDetails();
      renderAll();
    });
    el.paymentInstructionRows.appendChild(row);
  }

  if (selected) {
    renderSelectedInstructionDetails(selected);
  } else {
    renderSelectedInstructionDetails();
  }
}

function renderSelectedInstructionDetails(instructionOverride) {
  const instruction =
    instructionOverride ??
    latestInstructions.find((item) => item.id === appState.selectedInstructionId) ??
    latestInstructions[latestInstructions.length - 1] ??
    null;

  if (!instruction) {
    setText(el.selectedInstructionBadge, '-');
    setText(el.instructionDetailId, '-');
    setText(el.instructionDetailTypeStatus, '-');
    setText(el.instructionDetailProvider, '-');
    setText(el.instructionDetailProviderRef, '-');
    setText(el.instructionDetailIdempotency, '-');
    setText(el.instructionDetailAmount, '-');
    setText(el.instructionDetailCurrency, '-');
    setText(el.instructionDetailFailure, '-');
    return;
  }

  setText(el.selectedInstructionBadge, instruction.type);
  setText(el.instructionDetailId, instruction.id);
  setText(el.instructionDetailTypeStatus, `${instruction.type} / ${instruction.status}`);
  setText(el.instructionDetailProvider, instruction.providerCode ?? '-');
  setText(el.instructionDetailProviderRef, instruction.providerReference ?? '-');
  setText(el.instructionDetailIdempotency, instruction.idempotencyKey ?? '-');
  setText(el.instructionDetailAmount, String(instruction.amountMinor ?? '-'));
  setText(el.instructionDetailCurrency, instruction.currency ?? '-');
  setText(
    el.instructionDetailFailure,
    [instruction.failureCode, instruction.failureMessage].filter(Boolean).join(' - ') || '-',
  );
}

function renderLedger(entries) {
  appState.ledger = entries ?? [];
  el.ledgerRows.innerHTML = '';

  if (!appState.ledger.length) {
    el.ledgerRows.innerHTML = '<div class="px-3 py-4 text-xs text-slate-500">No ledger entries yet.</div>';
    return;
  }

  for (const row of appState.ledger) {
    const tr = document.createElement('div');
    tr.className = 'border-b border-slate-800 px-3 py-3 text-xs';
    tr.innerHTML = `
      <div class="flex items-start justify-between gap-3">
        <div>
          <div class="font-medium text-slate-100">${escapeHtml(row.direction)}</div>
          <div class="mt-1 text-[11px] text-slate-500">${escapeHtml(row.accountType)}</div>
        </div>
        <div class="text-right font-mono text-slate-100">${escapeHtml(String(row.amountMinor ?? '-'))}</div>
      </div>
      <div class="mt-2 text-[11px] text-slate-400">${escapeHtml(row.currency ?? '-')} | ${escapeHtml(row.reference ?? '-')}</div>
    `;
    el.ledgerRows.appendChild(tr);
  }
}

function renderOpsDashboard(snapshot) {
  if (!snapshot) {
    el.opsDashboardCards.innerHTML = '<div class="text-slate-500">No ops snapshot.</div>';
    return;
  }

  const cards = [
    ['Outbox backlog', snapshot.outbox?.backlog ?? 0],
    ['Outbox DLQ', snapshot.outbox?.deadLetter ?? 0],
    ['Inbox DLQ', snapshot.inbox?.deadLetter ?? 0],
    ['UNKNOWN instructions', snapshot.paymentInstructions?.unknown ?? 0],
    ['Open reconciliation mismatches', snapshot.reconciliation?.criticalOpenMismatches ?? 0],
    ['Auth failures', snapshot.auth?.recentFailures ?? 0],
  ];

  el.opsDashboardCards.innerHTML = cards
    .map(
      ([label, value]) => `
        <div class="rounded-2xl border border-slate-800 bg-slate-950 p-3">
          <div class="text-[11px] text-slate-500">${escapeHtml(label)}</div>
          <div class="mt-1 text-lg font-semibold text-slate-100">${escapeHtml(String(value))}</div>
        </div>
      `,
    )
    .join('');
}

function getAlertBadgeClass(level) {
  switch (level) {
    case 'CRITICAL':
      return 'bg-rose-500/15 text-rose-300';
    case 'HIGH':
      return 'bg-amber-500/15 text-amber-300';
    case 'MEDIUM':
      return 'bg-yellow-500/15 text-yellow-300';
    default:
      return 'bg-slate-500/15 text-slate-300';
  }
}

function renderAlertList(alerts) {
  if (!alerts?.length) {
    el.opsAlertsList.innerHTML = '<div class="text-slate-500">No active alerts.</div>';
    return;
  }

  el.opsAlertsList.innerHTML = alerts
    .map(
      (alert) => `
        <div class="rounded-2xl border border-slate-800 bg-slate-950 px-3 py-2">
          <div class="flex items-center justify-between gap-3">
            <span class="font-medium text-slate-100">${escapeHtml(alert.code)}</span>
            <span class="rounded-full px-2 py-1 text-[10px] font-semibold ${getAlertBadgeClass(alert.level)}">${escapeHtml(alert.level)}</span>
          </div>
          <div class="mt-1 text-[11px] text-slate-400">${escapeHtml(alert.message)}</div>
          <div class="mt-1 text-[11px] text-slate-500">value ${escapeHtml(String(alert.value))} | threshold ${escapeHtml(String(alert.threshold))}</div>
        </div>
      `,
    )
    .join('');
}

function renderDeadLetterList(container, items, kind) {
  if (!items?.length) {
    container.innerHTML = '<div class="text-slate-500">No items.</div>';
    return;
  }

  container.innerHTML = items
    .map(
      (item) => `
        <div class="rounded-2xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="font-medium text-slate-100">${escapeHtml(item.id ?? '-')}</div>
              <div class="mt-1 text-[11px] text-slate-500">${escapeHtml(item.partnerId ?? '-')}</div>
            </div>
            <button data-id="${escapeHtml(item.id ?? '')}" data-kind="${kind}" class="rounded bg-slate-800 px-2 py-1 text-[10px] hover:bg-slate-700">Retry</button>
          </div>
          <div class="mt-2 text-[11px] text-slate-400">${escapeHtml(item.lastError ?? item.reason ?? item.failureMessage ?? '-')}</div>
        </div>
      `,
    )
    .join('');

  container.querySelectorAll('button[data-id]').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.getAttribute('data-id');
      const currentKind = button.getAttribute('data-kind');
      if (!id) return;
      try {
        if (currentKind === 'outbox') {
          await client.admin.ops.retryOutboxDeadLetter(id);
        } else {
          await client.admin.ops.retryInboxDeadLetter(id);
        }
        log('Dead-letter requeued.', { kind: currentKind, id });
        await refreshOps();
      } catch (error) {
        log('Failed to retry dead-letter.', { error: String(error?.message ?? error) });
      }
    });
  });
}

function renderReconSummary(snapshot) {
  const summary = snapshot
    ? [
        ['Open mismatches', snapshot.reconciliationMismatchOpen ?? 0],
        ['Critical open', snapshot.reconciliationCriticalOpen ?? 0],
        ['Ledger unbalanced', snapshot.ledgerUnbalancedTotal ?? 0],
      ]
    : [];

  el.reconciliationSummary.innerHTML = summary.length
    ? summary
        .map(
          ([label, value]) => `
            <div class="rounded-2xl border border-slate-800 bg-slate-950 p-3">
              <div class="text-[11px] text-slate-500">${escapeHtml(label)}</div>
              <div class="mt-1 text-lg font-semibold text-slate-100">${escapeHtml(String(value))}</div>
            </div>
          `,
        )
        .join('')
    : '<div class="text-slate-500">No reconciliation data.</div>';
}

function renderReconciliationRuns(runs) {
  if (!runs?.length) {
    el.reconciliationRunsList.innerHTML = '<div class="text-slate-500">No recent runs.</div>';
    return;
  }

  el.reconciliationRunsList.innerHTML = runs
    .map(
      (run) => `
        <div class="rounded-2xl border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs">
          <div class="flex items-center justify-between gap-3">
            <div class="font-medium text-slate-100">${escapeHtml(run.providerCode ?? '-')}</div>
            <div class="text-[11px] text-slate-500">${escapeHtml(run.status ?? '-')}</div>
          </div>
          <div class="mt-1 text-[11px] text-slate-400">${escapeHtml(run.id ?? '-')}</div>
          <div class="mt-1 text-[11px] text-slate-500">Mismatchs ${escapeHtml(String(run.totalMismatches ?? 0))} | Matched ${escapeHtml(String(run.totalMatchedRecords ?? 0))}</div>
        </div>
      `,
    )
    .join('');
}

function renderReconciliationItems(items) {
  if (!items?.length) {
    el.reconciliationItemsList.innerHTML = '<div class="text-slate-500">No open items.</div>';
    return;
  }

  el.reconciliationItemsList.innerHTML = items
    .map(
      (item) => `
        <div class="rounded-2xl border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="font-medium text-slate-100">${escapeHtml(item.mismatchType ?? '-')}</div>
              <div class="mt-1 text-[11px] text-slate-500">${escapeHtml(item.providerCode ?? '-')} · ${escapeHtml(item.providerReference ?? '-')}</div>
            </div>
            <span class="rounded-full px-2 py-1 text-[10px] ${getAlertBadgeClass(item.severity ?? 'LOW')}">${escapeHtml(item.severity ?? '-')}</span>
          </div>
          <div class="mt-2 text-[11px] text-slate-400">${escapeHtml(item.details ? safeJson(item.details) : '-')}</div>
        </div>
      `,
    )
    .join('');
}

function renderDemoWebhookList(events) {
  if (!el.demoWebhookList) return;

  if (!events?.length) {
    el.demoWebhookList.innerHTML = '<div class="text-slate-500">No demo webhooks received.</div>';
    return;
  }

  el.demoWebhookList.innerHTML = events
    .map(
      (event) => `
        <div class="rounded-2xl border border-slate-800 bg-slate-950 px-3 py-2">
          <div class="flex items-center justify-between gap-3">
            <div class="text-[11px] text-slate-400">${escapeHtml(event.receivedAt ?? '')}</div>
            <div class="text-[11px] text-cyan-300">${escapeHtml(event.method ?? '')}</div>
          </div>
          <div class="mt-1 break-all text-[11px] text-slate-300">${escapeHtml(event.path ?? '')}</div>
          <pre class="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-900 p-2 text-[10px] text-slate-400">${escapeHtml(
            safeJson(event.body ?? {}),
          )}</pre>
        </div>
      `,
    )
    .join('');
}

function renderActionButtons() {
  const hasEscrow = Boolean(appState.escrow?.id);
  const status = appState.escrow?.status;
  const hasAdminToken = Boolean(el.adminToken.value.trim() || client?.adminToken);
  const strategy = getCurrentStrategy();
  const otpFilled = Boolean(el.deliveryOtpCode.value.trim());

  const depositInstruction = getLatestInstructionFromCache('DEPOSIT');
  const releaseInstruction = getLatestInstructionFromCache('RELEASE');
  const refundInstruction = getLatestInstructionFromCache('REFUND');

  setButtonState(el.btnSimDeposit, hasEscrow && status === 'PENDING_DEPOSIT' && hasAdminToken && Boolean(depositInstruction) && depositInstruction.status !== 'SUCCEEDED');
  setButtonState(el.btnMarkDispatched, hasEscrow && status === 'FUNDS_SECURED');
  setButtonState(el.btnMarkDelivered, hasEscrow && ['FUNDS_SECURED', 'DISPATCHED'].includes(status) && (strategy !== 'PHYSICAL_OTP' || otpFilled));
  setButtonState(el.btnRequestRelease, hasEscrow && ['DELIVERED', 'DISPUTE'].includes(status));
  setButtonState(el.btnSimRelease, hasEscrow && status === 'RELEASE_PENDING' && hasAdminToken && Boolean(releaseInstruction) && releaseInstruction.status !== 'SUCCEEDED');
  setButtonState(el.btnRequestRefund, hasEscrow && ['FUNDS_SECURED', 'DISPATCHED', 'DELIVERED', 'DISPUTE'].includes(status));
  setButtonState(el.btnSimRefund, hasEscrow && status === 'REFUND_PENDING' && hasAdminToken && Boolean(refundInstruction) && refundInstruction.status !== 'SUCCEEDED');
  setButtonState(el.btnOpenDispute, hasEscrow && ['FUNDS_SECURED', 'DISPATCHED', 'DELIVERED'].includes(status));
  setButtonState(el.btnResolveDispute, hasEscrow && status === 'DISPUTE' && hasAdminToken);
  setButtonState(el.btnResetDeliveryOtpLock, hasEscrow && hasAdminToken && strategy === 'PHYSICAL_OTP' && ['FUNDS_SECURED', 'DISPATCHED'].includes(status));
  setButtonState(el.btnSimulateSandbox, hasEscrow && hasAdminToken);
}

function setButtonState(button, enabled) {
  if (!button) return;
  button.disabled = !enabled;
  button.classList.toggle('opacity-50', !enabled);
  button.classList.toggle('cursor-not-allowed', !enabled);
}

function renderAll() {
  renderMode();
  renderFlowTabs();
  renderFlowHeader();
  renderFlowSteps();
  renderActorCards();
  renderStateCards();
  renderTimeline();
  renderReceipt();
  renderRequestResponse();
  renderActionButtons();
  el.currentEscrowId.textContent = appState.escrow?.id ?? '-';
  el.physicalOtpConfig.classList.toggle('hidden', el.escrowStrategy.value !== 'PHYSICAL_OTP');
}

async function refreshOnce() {
  if (!client) initClientFromInputs();

  if (!appState.escrow?.id) {
    latestInstructions = [];
    appState.ledger = [];
    renderPaymentInstructions([]);
    renderLedger([]);
    renderAll();
    return;
  }

  try {
    const escrow = await client.escrows.getById(appState.escrow.id);
    if (!appState.escrow || escrow.status !== appState.escrow.status) {
      logThrottled('Escrow status updated.', { from: appState.escrow?.status, to: escrow.status }, 5000);
    }
    appState.escrow = escrow;
  } catch (error) {
    logThrottled('Failed to fetch escrow.', { error: String(error?.message ?? error), statusCode: error?.statusCode ?? null }, 10000);
  }

  try {
    latestInstructions = await client.escrows.getInstructions(appState.escrow.id);
    renderPaymentInstructions(latestInstructions);
  } catch (error) {
    logThrottled('Failed to fetch payment instructions.', { error: String(error?.message ?? error), statusCode: error?.statusCode ?? null }, 10000);
  }

  try {
    const ledger = await client.escrows.getLedger(appState.escrow.id);
    const newIds = ledger.map((entry) => entry.id).filter((id) => !latestLedgerIds.has(id));
    if (newIds.length > 0) {
      logThrottled('New ledger entries received.', { count: newIds.length }, 5000);
    }
    latestLedgerIds = new Set(ledger.map((entry) => entry.id));
    renderLedger(ledger);
  } catch (error) {
    logThrottled('Failed to fetch ledger.', { error: String(error?.message ?? error), statusCode: error?.statusCode ?? null }, 10000);
  }

  buildReceipt();
  renderReceipt();
  renderAll();
}

async function refreshOps() {
  if (!client) initClientFromInputs();
  if (Date.now() < opsRefreshPausedUntilMs) return;

  const internalOpsKey = el.internalOpsKey.value.trim();
  const hasAdminToken = Boolean(el.adminToken.value.trim() || client?.adminToken);

  el.opsStatusBadge.textContent = 'loading...';

  try {
    const partnerFilter = el.partnerId.value.trim() || undefined;
    const adminPromises = hasAdminToken
      ? Promise.all([
          client.admin.ops.dashboard(),
          client.admin.ops.alerts(),
          client.admin.ops.outboxDeadLetter(5, partnerFilter),
          client.admin.ops.inboxDeadLetter(5, partnerFilter),
          client.admin.ops.reconciliationRuns({ take: 5, partnerId: partnerFilter }),
          client.admin.ops.reconciliationItems({ take: 8, status: 'OPEN' }),
        ])
      : Promise.resolve([null, [], [], [], [], []]);
    const metricsPromise = internalOpsKey
      ? client.observability.metrics(internalOpsKey)
      : Promise.resolve('Configure the Internal Ops Key to view metrics.');
    const demoWebhooksPromise = client.demoWebhooks.list().catch(() => []);

    const [[dashboard, alerts, outboxDeadLetter, inboxDeadLetter, reconciliationRuns, reconciliationItems], metrics, demoWebhooks] =
      await Promise.all([adminPromises, metricsPromise, demoWebhooksPromise]);

    lastOpsSnapshotAt = Date.now();
    el.opsStatusBadge.textContent = `ok ${new Date(lastOpsSnapshotAt).toLocaleTimeString()}`;
    renderOpsDashboard(dashboard);
    renderAlertList(alerts);
    renderDeadLetterList(el.outboxDeadLetterList, outboxDeadLetter, 'outbox');
    renderDeadLetterList(el.inboxDeadLetterList, inboxDeadLetter, 'inbox');
    renderReconSummary(dashboard);
    renderReconciliationRuns(reconciliationRuns);
    renderReconciliationItems(reconciliationItems);
    renderDemoWebhookList(demoWebhooks);
    el.opsMetrics.textContent = metrics || '-';
  } catch (error) {
    const message = String(error?.message ?? error);
    const statusCode = error?.statusCode ?? null;

    if (isAuthRelatedError(error)) {
      opsRefreshPausedUntilMs = Date.now() + 30000;
      el.opsStatusBadge.textContent = 'session expired';
      el.opsMetrics.textContent = 'Administrative session expired or internal key missing.';
      logThrottled('Failed to refresh ops console.', { error: message, statusCode, reason: 'auth' }, 60000);
      return;
    }

    el.opsStatusBadge.textContent = 'error';
    logThrottled('Failed to refresh ops console.', { error: message, statusCode }, 30000);
    el.opsMetrics.textContent = `Failed to load metrics: ${message}`;
  }
}

function startPolling() {
  if (pollingTimer) clearInterval(pollingTimer);
  pollingTimer = setInterval(() => {
    void refreshOnce();
    if (Date.now() - lastOpsSnapshotAt > 10000 && Date.now() >= opsRefreshPausedUntilMs) {
      void refreshOps();
    }
  }, 2000);
}

function getAdminFlowLabel() {
  return appState.mode === 'advanced' ? 'Advanced/API Mode' : 'Guided Mode';
}

async function ensureAdminSession() {
  if (!client) initClientFromInputs();

  if (client.adminToken) return client.adminToken;

  const username = el.adminUsername.value.trim() || 'admin';
  const password = el.adminPassword.value;
  if (!password.trim()) {
    const session = await client.admin.bootstrapDemo();
    el.adminToken.value = session.accessToken;
    client.admin.setToken(session.accessToken);
    persistCurrentConfig();
    opsRefreshPausedUntilMs = 0;
    log('Admin session bootstrapped.', { roles: session.roles ?? [], expiresAt: session.expiresAt });
    return session.accessToken;
  }

  const payload = {
    username,
    password,
    ...(el.adminMfaCode.value.trim() ? { mfaCode: el.adminMfaCode.value.trim() } : {}),
  };
  const session = await client.admin.login(payload);
  el.adminToken.value = session.accessToken;
  client.admin.setToken(session.accessToken);
  persistCurrentConfig();
  opsRefreshPausedUntilMs = 0;
  log('Admin session started.', { roles: session.roles ?? [], expiresAt: session.expiresAt });
  return session.accessToken;
}

async function createDemoPartner() {
  await ensureAdminSession();
  const baseUrl = getBaseUrl().replace(/\/+$/g, '');
  const partnerPayload = {
    ...DEMO_PARTNER_TEMPLATE,
    code: buildDemoPartnerCode(),
    webhookUrl: `${baseUrl}/demo/webhooks/arkhe`,
  };

  const partner = await recordAction(
    {
      actor: 'Admin',
      method: 'POST',
      path: '/admin/partners',
      endpoint: 'POST /admin/partners',
      payload: partnerPayload,
    },
    () => client.admin.createPartner(partnerPayload),
  );

  appState.partner = partner;
  el.partnerId.value = partner.id;
  el.apiKey.value = partner.apiKey;
  persistCurrentConfig();
  initClientFromInputs();
  addTimelineEvent({
    actor: 'Admin',
    eventType: 'partner.created',
    description: 'Demo partner created and API key issued.',
    relatedStatus: 'Partner ready',
    instructionId: '-',
  });
  log('Demo partner created.', partner);
  renderAll();
  return partner;
}

async function createEscrowDemo() {
  if (!client) initClientFromInputs();
  if (!el.partnerId.value.trim() || !el.apiKey.value.trim()) {
    throw new Error('Create or load the demo partner first.');
  }

  const selectedStrategy = el.escrowStrategy.value;
  const metadata = {};
  if (selectedStrategy === 'PHYSICAL_OTP') {
    if (!el.deliveryOtpCode.value.trim()) {
      throw new Error('For PHYSICAL_OTP, fill the delivery OTP.');
    }
    const expiryMinutes = Number(el.deliveryOtpExpiryMinutes.value.trim() || '30');
    const safeExpiryMinutes = Number.isFinite(expiryMinutes) && expiryMinutes > 0 ? Math.floor(expiryMinutes) : 30;
    metadata.deliveryOtpCode = el.deliveryOtpCode.value.trim();
    metadata.deliveryOtpExpiresAt = new Date(Date.now() + safeExpiryMinutes * 60 * 1000).toISOString();
    metadata.deliveryOtpMaxAttempts = 3;
  }

  const dto = {
    externalReference: buildDemoExternalReference(),
    amountMinor: el.amountMinor.value.trim() || DEMO_AMOUNT_MINOR,
    currency: el.currency.value,
    buyerReference: el.buyerReference.value.trim() || DEMO_BUYER,
    sellerReference: el.sellerReference.value.trim() || DEMO_SELLER,
    description: el.description.value.trim() || 'Protected marketplace order for demo validation',
    escrowStrategy: selectedStrategy,
    metadata: Object.keys(metadata).length ? metadata : undefined,
  };

  const idempotencyKey = `escrow-create-${randomId('demo')}`;
  const escrow = await recordAction(
    {
      actor: 'Partner / Marketplace',
      method: 'POST',
      path: '/escrows',
      endpoint: 'POST /escrows',
      idempotencyKey,
      payload: dto,
    },
    () => client.escrows.create(dto, { idempotencyKey }),
  );

  appState.escrow = escrow;
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 1);
  appState.selectedStepIndex = appState.currentStepIndex;
  appState.selectedInstructionId = null;
  latestInstructions = [];
  latestLedgerIds = new Set();
  el.currentEscrowId.textContent = escrow.id;
  log('Escrow created.', { id: escrow.id, status: escrow.status, strategy: escrow.escrowStrategy });
  await refreshOnce();
  addTimelineEvent({
    actor: 'Partner / Marketplace',
    eventType: 'escrow.created',
    description: 'Escrow created with initial deposit instruction.',
    relatedStatus: escrow.status,
    instructionId: getLatestInstructionFromCache('DEPOSIT')?.id ?? '-',
  });
  return escrow;
}

async function confirmFunding() {
  const instruction = getLatestInstructionFromCache('DEPOSIT');
  if (!instruction) throw new Error('No DEPOSIT instruction found for this escrow.');
  const providerEventId = randomId('provider');
  await recordAction(
    {
      actor: 'Financial Executor',
      method: 'POST',
      path: `/admin/sandbox/psp/instructions/${instruction.id}/succeed`,
      endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
      providerEventId,
      payload: { providerEventId, reason: 'Demo funding confirmation.' },
    },
    () => client.admin.simulateSandboxInstruction(instruction.id, 'succeed', { providerEventId, reason: 'Demo funding confirmation.' }),
  );
  addTimelineEvent({
    actor: 'Financial Executor',
    eventType: 'payment.deposit.confirmed',
    description: 'Deposit confirmation recorded by the executor.',
    relatedStatus: 'FUNDS_SECURED',
    instructionId: instruction.id,
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 2);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Funding confirmed by executor.', { paymentInstructionId: instruction.id, providerEventId });
  await refreshOnce();
}

async function markDispatched() {
  const updated = await recordAction(
    {
      actor: 'Partner / Marketplace',
      method: 'POST',
      path: `/escrows/${appState.escrow.id}/mark-dispatched`,
      endpoint: 'POST /escrows/:id/mark-dispatched',
      payload: { reason: 'Shipment confirmed via demo console.' },
    },
    () => client.escrows.markDispatched(appState.escrow.id, { reason: 'Shipment confirmed via demo console.' }),
  );
  appState.escrow = updated;
  addTimelineEvent({
    actor: 'Partner / Marketplace',
    eventType: 'fulfillment.dispatched',
    description: 'Fulfillment marked as dispatched.',
    relatedStatus: updated.status,
    instructionId: '-',
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 3);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Fulfillment marked as dispatched.', { id: updated.id, status: updated.status });
  await refreshOnce();
}

async function markDelivered() {
  const payload = {
    reason: 'Delivery confirmed via demo console.',
  };
  if (getCurrentStrategy() === 'PHYSICAL_OTP') {
    payload.deliveryOtp = el.deliveryOtpCode.value.trim() || undefined;
  }
  const updated = await recordAction(
    {
      actor: 'Partner / Marketplace',
      method: 'POST',
      path: `/escrows/${appState.escrow.id}/mark-delivered`,
      endpoint: 'POST /escrows/:id/mark-delivered',
      payload,
    },
    () => client.escrows.markDelivered(appState.escrow.id, payload),
  );
  appState.escrow = updated;
  addTimelineEvent({
    actor: 'Partner / Marketplace',
    eventType: 'fulfillment.delivered',
    description: 'Fulfillment marked as delivered.',
    relatedStatus: updated.status,
    instructionId: '-',
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 4);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Fulfillment marked as delivered.', { id: updated.id, status: updated.status });
  await refreshOnce();
}

async function requestRelease() {
  const idempotencyKey = `release-${randomId('demo')}`;
  const instruction = await recordAction(
    {
      actor: 'Arkhe Engine',
      method: 'POST',
      path: `/escrows/${appState.escrow.id}/request-release`,
      endpoint: 'POST /escrows/:id/request-release',
      idempotencyKey,
      payload: {},
    },
    () => client.escrows.requestRelease(appState.escrow.id, { idempotencyKey }),
  );
  addTimelineEvent({
    actor: 'Arkhe Engine',
    eventType: 'payment.release.requested',
    description: 'Arkhe emitted a release PaymentInstruction.',
    relatedStatus: 'RELEASE_PENDING',
    instructionId: instruction.id,
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 5);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Release instruction emitted.', { paymentInstructionId: instruction.id, status: instruction.status });
  await refreshOnce();
}

async function confirmPayout() {
  const instruction = getLatestInstructionFromCache('RELEASE');
  if (!instruction) throw new Error('No RELEASE instruction found for this escrow.');
  const providerEventId = randomId('provider');
  await recordAction(
    {
      actor: 'Financial Executor',
      method: 'POST',
      path: `/admin/sandbox/psp/instructions/${instruction.id}/succeed`,
      endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
      providerEventId,
      payload: { providerEventId, reason: 'Demo payout confirmation.' },
    },
    () => client.admin.simulateSandboxInstruction(instruction.id, 'succeed', { providerEventId, reason: 'Demo payout confirmation.' }),
  );
  addTimelineEvent({
    actor: 'Financial Executor',
    eventType: 'payment.release.confirmed',
    description: 'Executor confirmed payout.',
    relatedStatus: 'COMPLETED',
    instructionId: instruction.id,
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 6);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Payout confirmed by executor.', { paymentInstructionId: instruction.id, providerEventId });
  await refreshOnce();
}

async function requestRefund() {
  const idempotencyKey = `refund-${randomId('demo')}`;
  const instruction = await recordAction(
    {
      actor: 'Arkhe Engine',
      method: 'POST',
      path: `/escrows/${appState.escrow.id}/request-refund`,
      endpoint: 'POST /escrows/:id/request-refund',
      idempotencyKey,
      payload: {},
    },
    () => client.escrows.requestRefund(appState.escrow.id, { idempotencyKey }),
  );
  addTimelineEvent({
    actor: 'Arkhe Engine',
    eventType: 'payment.refund.requested',
    description: 'Arkhe emitted a refund PaymentInstruction.',
    relatedStatus: 'REFUND_PENDING',
    instructionId: instruction.id,
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 3);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Refund instruction emitted.', { paymentInstructionId: instruction.id, status: instruction.status });
  await refreshOnce();
}

async function confirmRefund() {
  const instruction = getLatestInstructionFromCache('REFUND');
  if (!instruction) throw new Error('No REFUND instruction found for this escrow.');
  const providerEventId = randomId('provider');
  await recordAction(
    {
      actor: 'Financial Executor',
      method: 'POST',
      path: `/admin/sandbox/psp/instructions/${instruction.id}/succeed`,
      endpoint: 'POST /admin/sandbox/psp/instructions/:id/succeed',
      providerEventId,
      payload: { providerEventId, reason: 'Demo refund confirmation.' },
    },
    () => client.admin.simulateSandboxInstruction(instruction.id, 'succeed', { providerEventId, reason: 'Demo refund confirmation.' }),
  );
  addTimelineEvent({
    actor: 'Financial Executor',
    eventType: 'payment.refund.confirmed',
    description: 'Executor confirmed refund.',
    relatedStatus: 'REFUNDED',
    instructionId: instruction.id,
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 4);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Refund confirmed by executor.', { paymentInstructionId: instruction.id, providerEventId });
  await refreshOnce();
}

async function openDispute() {
  const disputePayload = {
    category: el.disputeCategory.value,
    reason: el.disputeReason.value.trim() || undefined,
    evidenceUrls: parseCommaSeparatedUrls(el.disputeEvidenceUrls.value),
  };
  const updated = await recordAction(
    {
      actor: 'Partner / Marketplace',
      method: 'POST',
      path: `/escrows/${appState.escrow.id}/open-dispute`,
      endpoint: 'POST /escrows/:id/open-dispute',
      payload: disputePayload,
    },
    () => client.escrows.openDispute(appState.escrow.id, disputePayload),
  );
  appState.escrow = updated;
  addTimelineEvent({
    actor: 'Partner / Marketplace',
    eventType: 'dispute.opened',
    description: 'Dispute opened for review.',
    relatedStatus: updated.status,
    instructionId: '-',
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 4);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Dispute opened.', { id: updated.id, status: updated.status });
  await refreshOnce();
}

async function resolveDispute() {
  if (!el.disputeDecisionSummary.value.trim()) {
    throw new Error('Fill the dispute decision summary before resolving the dispute.');
  }

  const idempotencyKey = `dispute-resolve-${randomId('demo')}`;
  const resolutionPayload = {
    partnerId: el.partnerId.value.trim(),
    resolution: el.disputeResolution.value,
    providerCode: el.disputeProviderCode.value.trim() || undefined,
    reason: el.disputeReason.value.trim() || undefined,
    decisionSummary: el.disputeDecisionSummary.value.trim(),
    decisionEvidenceUrls: parseCommaSeparatedUrls(el.disputeDecisionEvidenceUrls.value),
  };

  const instruction = await recordAction(
    {
      actor: 'Admin / Resolver',
      method: 'POST',
      path: `/admin/escrows/${appState.escrow.id}/resolve-dispute`,
      endpoint: 'POST /admin/escrows/:id/resolve-dispute',
      idempotencyKey,
      payload: resolutionPayload,
    },
    () => client.admin.resolveDispute(appState.escrow.id, resolutionPayload, { idempotencyKey }),
  );

  addTimelineEvent({
    actor: 'Admin / Resolver',
    eventType: 'dispute.resolved',
    description: `Dispute resolved to ${resolutionPayload.resolution.toLowerCase()}.`,
    relatedStatus: resolutionPayload.resolution === 'REFUND' ? 'REFUND_PENDING' : 'RELEASE_PENDING',
    instructionId: instruction.id,
  });
  appState.currentStepIndex = Math.max(appState.currentStepIndex, 6);
  appState.selectedStepIndex = appState.currentStepIndex;
  log('Dispute resolved.', {
    paymentInstructionId: instruction.id,
    resolution: resolutionPayload.resolution,
    status: instruction.status,
  });
  await refreshOnce();
}

async function resetDeliveryOtpLock() {
  const updated = await recordAction(
    {
      actor: 'Admin',
      method: 'POST',
      path: `/admin/escrows/${appState.escrow.id}/reset-delivery-otp-lock`,
      endpoint: 'POST /admin/escrows/:id/reset-delivery-otp-lock',
      payload: { partnerId: el.partnerId.value.trim(), reason: 'Demo validation reset.' },
    },
    () => client.admin.resetDeliveryOtpLock(appState.escrow.id, { partnerId: el.partnerId.value.trim(), reason: 'Demo validation reset.' }),
  );
  log('Delivery OTP lock reset.', { id: updated.id, status: updated.status });
  await refreshOnce();
}

async function simulateSandboxInstruction() {
  const instructionType = el.sandboxInstructionType.value;
  const action = el.sandboxInstructionAction.value;
  const instruction = getLatestInstructionFromCache(instructionType);
  if (!instruction) {
    throw new Error(`No ${instructionType} instruction found for this escrow.`);
  }

  const providerEventId = randomId('provider');
  await recordAction(
    {
      actor: 'Financial Executor',
      method: 'POST',
      path: `/admin/sandbox/psp/instructions/${instruction.id}/${action}`,
      endpoint: `POST /admin/sandbox/psp/instructions/:id/${action}`,
      providerEventId,
      payload: { providerEventId, reason: 'Manual sandbox simulation from the console.' },
    },
    () => client.admin.simulateSandboxInstruction(instruction.id, action, { providerEventId, reason: 'Manual sandbox simulation from the console.' }),
  );
  log('Sandbox instruction simulated.', { instructionType, action, paymentInstructionId: instruction.id, providerEventId });
  await refreshOnce();
}

function getStepHandler(stepId) {
  switch (stepId) {
    case 'create_partner':
      return createDemoPartner;
    case 'create_escrow':
      return createEscrowDemo;
    case 'confirm_funding':
      return confirmFunding;
    case 'mark_dispatched':
      return markDispatched;
    case 'mark_delivered':
      return markDelivered;
    case 'request_release':
      return requestRelease;
    case 'confirm_payout':
      return confirmPayout;
    case 'request_refund':
      return requestRefund;
    case 'confirm_refund':
      return confirmRefund;
    case 'open_dispute':
      return openDispute;
    case 'show_disputed_state':
      return refreshOnce;
    case 'resolve_dispute':
      return resolveDispute;
    case 'confirm_resolution':
      return async () => {
        const instruction = getLatestInstructionOfTypes(['RELEASE', 'REFUND']);
        if (!instruction) throw new Error('No release or refund instruction found for dispute resolution.');
        if (instruction.type === 'RELEASE') {
          return confirmPayout();
        }
        return confirmRefund();
      };
    case 'show_receipt':
      return async () => {
        buildReceipt();
        renderReceipt();
        addTimelineEvent({
          actor: 'Arkhe Engine',
          eventType: 'receipt.ready',
          description: 'Receipt and technical trail are available.',
          relatedStatus: appState.escrow?.status ?? '-',
          instructionId: getLatestInstructionOfTypes(['RELEASE', 'REFUND'])?.id ?? '-',
        });
      };
    default:
      return null;
  }
}

async function runSelectedStep() {
  const blueprint = FLOW_BLUEPRINTS[appState.flow];
  const step = blueprint.steps[appState.selectedStepIndex];
  if (!step) return;

  if (appState.selectedStepIndex < appState.currentStepIndex) {
    throw new Error('The selected step is already behind the current step.');
  }

  while (appState.currentStepIndex <= appState.selectedStepIndex && appState.currentStepIndex < blueprint.steps.length) {
    await runNextStep();
  }
}

async function runNextStep() {
  const blueprint = FLOW_BLUEPRINTS[appState.flow];
  const step = blueprint.steps[appState.currentStepIndex];
  if (!step) {
    buildReceipt();
    renderReceipt();
    renderAll();
    return;
  }

  appState.selectedStepIndex = appState.currentStepIndex;
  const handler = getStepHandler(step.id);
  if (!handler) {
    throw new Error(`No handler found for step ${step.id}.`);
  }

  await handler();

  if (step.id === 'show_receipt') {
    appState.currentStepIndex = blueprint.steps.length;
  } else {
    appState.currentStepIndex = Math.min(appState.currentStepIndex + 1, blueprint.steps.length);
  }
  appState.selectedStepIndex = Math.min(appState.currentStepIndex, blueprint.steps.length - 1);
  buildReceipt();
  renderAll();
}

async function loginAdminFromInputs() {
  if (!client) initClientFromInputs();

  const username = el.adminUsername.value.trim() || 'admin';
  const password = el.adminPassword.value;

  if (!password.trim()) {
    const session = await client.admin.bootstrapDemo();
    el.adminToken.value = session.accessToken;
    client.admin.setToken(session.accessToken);
    persistCurrentConfig();
    opsRefreshPausedUntilMs = 0;
    log('Admin demo session bootstrapped.', { roles: session.roles ?? [], expiresAt: session.expiresAt });
    void refreshOps();
    return session;
  }

  const payload = {
    username,
    password,
    ...(el.adminMfaCode.value.trim() ? { mfaCode: el.adminMfaCode.value.trim() } : {}),
  };

  const session = await client.admin.login(payload);
  el.adminToken.value = session.accessToken;
  client.admin.setToken(session.accessToken);
  persistCurrentConfig();
  opsRefreshPausedUntilMs = 0;
  log('Admin login succeeded.', { roles: session.roles ?? [], expiresAt: session.expiresAt });
  void refreshOps();
  return session;
}

async function runAutoBootstrap() {
  if (autoBootstrapStarted) return;
  autoBootstrapStarted = true;

  const urlConfig = readUrlConfig();
  if (!urlConfig.autoBootstrap) return;

  try {
    if (!client?.adminToken) {
      await loginAdminFromInputs();
    }

    if (!el.partnerId.value.trim() || !el.apiKey.value.trim()) {
      await createDemoPartner();
    }

    logThrottled('Automatic bootstrap complete.', undefined, 30000);
  } catch (error) {
    logThrottled('Automatic bootstrap failed.', { error: String(error?.message ?? error) }, 60000);
  }
}

function resetDemoState() {
  appState.flow = 'release';
  appState.currentStepIndex = 0;
  appState.selectedStepIndex = 0;
  appState.partner = null;
  appState.escrow = null;
  appState.paymentInstructions = [];
  appState.ledger = [];
  appState.events = [];
  appState.receipt = null;
  appState.lastRequest = null;
  appState.lastResponse = null;
  latestInstructions = [];
  latestLedgerIds = new Set();
  appState.selectedInstructionId = null;
  el.currentEscrowId.textContent = '-';
  buildReceipt();
  renderAll();
  renderPaymentInstructions([]);
  renderLedger([]);
  renderRequestResponse();
  log('Demo reset completed.');
}

function bindEvents() {
  el.saveClient.addEventListener('click', () => {
    persistCurrentConfig();
    initClientFromInputs();
    void refreshOps();
  });

  el.btnBootstrapDemo.addEventListener('click', async () => {
    try {
      await createDemoPartner();
    } catch (error) {
      log('Failed to create demo partner.', { error: String(error?.message ?? error) });
    }
  });

  el.btnAdminLogin.addEventListener('click', async () => {
    try {
      await loginAdminFromInputs();
    } catch (error) {
      log('Admin login failed.', { error: String(error?.message ?? error) });
    }
  });

  el.btnClearLogs.addEventListener('click', () => {
    el.logs.textContent = '';
  });

  el.btnForceRefresh.addEventListener('click', () => {
    void refreshOnce();
  });

  el.resetDemoBtn.addEventListener('click', () => {
    resetDemoState();
  });

  el.guidedModeBtn.addEventListener('click', () => {
    appState.mode = 'guided';
    persistCurrentConfig();
    renderAll();
  });

  el.advancedModeBtn.addEventListener('click', () => {
    appState.mode = 'advanced';
    persistCurrentConfig();
    renderAll();
  });

  el.flowPills.forEach((button) => {
    button.addEventListener('click', () => {
      appState.flow = button.dataset.flow;
      appState.currentStepIndex = 0;
      appState.selectedStepIndex = 0;
      persistCurrentConfig();
      renderAll();
    });
  });

  el.runNextStepBtn.addEventListener('click', async () => {
    try {
      await runNextStep();
    } catch (error) {
      log('Run next step failed.', { error: String(error?.message ?? error) });
    }
  });

  el.runSelectedStepBtn.addEventListener('click', async () => {
    try {
      await runSelectedStep();
    } catch (error) {
      log('Run selected step failed.', { error: String(error?.message ?? error) });
    }
  });

  el.createEscrowForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await createEscrowDemo();
    } catch (error) {
      log('Failed to create escrow.', { error: String(error?.message ?? error) });
    }
  });

  el.escrowStrategy.addEventListener('change', () => {
    renderAll();
  });

  el.deliveryOtpCode.addEventListener('input', () => {
    updateActionButtons();
  });

  el.btnSimDeposit.addEventListener('click', async () => {
    try {
      await confirmFunding();
    } catch (error) {
      log('Failed to confirm funding.', { error: String(error?.message ?? error) });
    }
  });

  el.btnMarkDispatched.addEventListener('click', async () => {
    try {
      await markDispatched();
    } catch (error) {
      log('Failed to mark dispatched.', { error: String(error?.message ?? error) });
    }
  });

  el.btnMarkDelivered.addEventListener('click', async () => {
    try {
      await markDelivered();
    } catch (error) {
      log('Failed to mark delivered.', { error: String(error?.message ?? error) });
    }
  });

  el.btnRequestRelease.addEventListener('click', async () => {
    try {
      await requestRelease();
    } catch (error) {
      log('Failed to emit release instruction.', { error: String(error?.message ?? error) });
    }
  });

  el.btnSimRelease.addEventListener('click', async () => {
    try {
      await confirmPayout();
    } catch (error) {
      log('Failed to confirm payout.', { error: String(error?.message ?? error) });
    }
  });

  el.btnRequestRefund.addEventListener('click', async () => {
    try {
      await requestRefund();
    } catch (error) {
      log('Failed to emit refund instruction.', { error: String(error?.message ?? error) });
    }
  });

  el.btnSimRefund.addEventListener('click', async () => {
    try {
      await confirmRefund();
    } catch (error) {
      log('Failed to confirm refund.', { error: String(error?.message ?? error) });
    }
  });

  el.btnOpenDispute.addEventListener('click', async () => {
    try {
      await openDispute();
    } catch (error) {
      log('Failed to open dispute.', { error: String(error?.message ?? error) });
    }
  });

  el.btnResolveDispute.addEventListener('click', async () => {
    try {
      await resolveDispute();
    } catch (error) {
      log('Failed to resolve dispute.', { error: String(error?.message ?? error) });
    }
  });

  el.btnResetDeliveryOtpLock.addEventListener('click', async () => {
    try {
      await resetDeliveryOtpLock();
    } catch (error) {
      log('Failed to reset OTP lock.', { error: String(error?.message ?? error) });
    }
  });

  el.btnSimulateSandbox.addEventListener('click', async () => {
    try {
      await simulateSandboxInstruction();
    } catch (error) {
      log('Failed to simulate sandbox instruction.', { error: String(error?.message ?? error) });
    }
  });

  el.btnRefreshOps.addEventListener('click', () => {
    void refreshOps();
  });
  el.btnRefreshOutbox.addEventListener('click', () => {
    void refreshOps();
  });
  el.btnRefreshInbox.addEventListener('click', () => {
    void refreshOps();
  });
  el.btnRefreshRecon.addEventListener('click', () => {
    void refreshOps();
  });
  el.btnRefreshDemoWebhooks.addEventListener('click', () => {
    void refreshOps();
  });
}

function updateActionButtons() {
  renderActionButtons();
}

function initialize() {
  const cfg = mergeDefinedConfig(loadConfig(), readUrlConfig());
  applyConfigToInputs(cfg);
  initClientFromInputs();
  updateLinks();
  buildReceipt();
  renderPaymentInstructions([]);
  renderLedger([]);
  renderRequestResponse();
  renderAll();
  bindEvents();
  startPolling();
  void refreshOps();
  void runAutoBootstrap();
}

initialize();
