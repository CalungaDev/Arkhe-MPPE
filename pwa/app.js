import { createProtectedPayApiClient } from './api-client.js';

const STORAGE_KEY = 'arkhe-protected-pay-demo-v1';

const THEMES = [
  { id: 'arkhe', label: 'Arkhe' },
  { id: 'partner', label: 'Partner' },
  { id: 'executor', label: 'Financial Executor' },
  { id: 'neutral', label: 'Neutral' },
];

const FLOW_DEFS = {
  release: {
    title: 'Release flow',
    steps: [
      {
        title: 'Create protected transaction',
        actor: 'Buyer',
        statusBefore: 'Draft',
        statusAfter: 'PENDING_DEPOSIT',
        summary: 'Open the escrow and lock the commercial terms.',
        actionLabel: 'Create transaction',
        action: 'createTransaction',
      },
      {
        title: 'Buyer pays',
        actor: 'Buyer',
        statusBefore: 'PENDING_DEPOSIT',
        statusAfter: 'PENDING_DEPOSIT',
        summary: 'The buyer completes payment in the partner experience.',
        actionLabel: 'Record buyer payment',
        action: 'buyerPays',
      },
      {
        title: 'Financial executor confirms funding',
        actor: 'Financial Executor',
        statusBefore: 'PENDING_DEPOSIT',
        statusAfter: 'FUNDS_SECURED',
        summary: 'Arkhe waits for the executor to confirm the money movement.',
        actionLabel: 'Confirm funding',
        action: 'confirmFunding',
      },
      {
        title: 'Merchant marks order delivered',
        actor: 'Merchant',
        statusBefore: 'FUNDS_SECURED',
        statusAfter: 'DELIVERED',
        summary: 'Delivery is recorded without moving funds.',
        actionLabel: 'Mark delivered',
        action: 'markDelivered',
      },
      {
        title: 'Buyer confirms delivery',
        actor: 'Buyer',
        statusBefore: 'DELIVERED',
        statusAfter: 'DELIVERED',
        summary: 'The buyer confirms receipt so Arkhe can prepare the release.',
        actionLabel: 'Confirm delivery',
        action: 'confirmDelivery',
      },
      {
        title: 'Arkhe emits release instruction',
        actor: 'Arkhe Core',
        statusBefore: 'DELIVERED',
        statusAfter: 'RELEASE_PENDING',
        summary: 'Arkhe creates an auditable PaymentInstruction.',
        actionLabel: 'Emit release instruction',
        action: 'emitReleaseInstruction',
      },
      {
        title: 'Financial executor confirms payout',
        actor: 'Financial Executor',
        statusBefore: 'RELEASE_PENDING',
        statusAfter: 'COMPLETED',
        summary: 'The authorized executor confirms the payout.',
        actionLabel: 'Confirm payout',
        action: 'confirmPayout',
      },
      {
        title: 'Transaction completed',
        actor: 'Arkhe Core',
        statusBefore: 'COMPLETED',
        statusAfter: 'COMPLETED',
        summary: 'The final receipt is ready.',
        actionLabel: 'Show receipt',
        action: 'receipt',
      },
    ],
  },
  refund: {
    title: 'Refund flow',
    steps: [
      {
        title: 'Create protected transaction',
        actor: 'Buyer',
        statusBefore: 'Draft',
        statusAfter: 'PENDING_DEPOSIT',
        summary: 'Open the escrow and lock the commercial terms.',
        actionLabel: 'Create transaction',
        action: 'createTransaction',
      },
      {
        title: 'Buyer pays',
        actor: 'Buyer',
        statusBefore: 'PENDING_DEPOSIT',
        statusAfter: 'PENDING_DEPOSIT',
        summary: 'The buyer completes payment in the partner experience.',
        actionLabel: 'Record buyer payment',
        action: 'buyerPays',
      },
      {
        title: 'Financial executor confirms funding',
        actor: 'Financial Executor',
        statusBefore: 'PENDING_DEPOSIT',
        statusAfter: 'FUNDS_SECURED',
        summary: 'Arkhe waits for the executor to confirm the money movement.',
        actionLabel: 'Confirm funding',
        action: 'confirmFunding',
      },
      {
        title: 'Buyer requests refund',
        actor: 'Buyer',
        statusBefore: 'FUNDS_SECURED',
        statusAfter: 'FUNDS_SECURED',
        summary: 'The buyer asks for the protected payment to be refunded.',
        actionLabel: 'Request refund',
        action: 'buyerRequestsRefund',
      },
      {
        title: 'Arkhe emits refund instruction',
        actor: 'Arkhe Core',
        statusBefore: 'FUNDS_SECURED',
        statusAfter: 'REFUND_PENDING',
        summary: 'Arkhe creates an auditable PaymentInstruction.',
        actionLabel: 'Emit refund instruction',
        action: 'emitRefundInstruction',
      },
      {
        title: 'Financial executor confirms refund',
        actor: 'Financial Executor',
        statusBefore: 'REFUND_PENDING',
        statusAfter: 'REFUNDED',
        summary: 'The authorized executor confirms the refund.',
        actionLabel: 'Confirm refund',
        action: 'confirmRefund',
      },
      {
        title: 'Transaction refunded',
        actor: 'Arkhe Core',
        statusBefore: 'REFUNDED',
        statusAfter: 'REFUNDED',
        summary: 'The final receipt is ready.',
        actionLabel: 'Show receipt',
        action: 'receipt',
      },
    ],
  },
  dispute: {
    title: 'Dispute flow',
    steps: [
      {
        title: 'Create protected transaction',
        actor: 'Buyer',
        statusBefore: 'Draft',
        statusAfter: 'PENDING_DEPOSIT',
        summary: 'Open the escrow and lock the commercial terms.',
        actionLabel: 'Create transaction',
        action: 'createTransaction',
      },
      {
        title: 'Buyer pays',
        actor: 'Buyer',
        statusBefore: 'PENDING_DEPOSIT',
        statusAfter: 'PENDING_DEPOSIT',
        summary: 'The buyer completes payment in the partner experience.',
        actionLabel: 'Record buyer payment',
        action: 'buyerPays',
      },
      {
        title: 'Financial executor confirms funding',
        actor: 'Financial Executor',
        statusBefore: 'PENDING_DEPOSIT',
        statusAfter: 'FUNDS_SECURED',
        summary: 'Arkhe waits for the executor to confirm the money movement.',
        actionLabel: 'Confirm funding',
        action: 'confirmFunding',
      },
      {
        title: 'Buyer opens dispute',
        actor: 'Buyer',
        statusBefore: 'FUNDS_SECURED',
        statusAfter: 'DISPUTED',
        summary: 'The escrow enters a disputed state while the issue is reviewed.',
        actionLabel: 'Open dispute',
        action: 'openDispute',
      },
      {
        title: 'Resolver chooses an outcome',
        actor: 'Resolver',
        statusBefore: 'DISPUTED',
        statusAfter: 'DISPUTED',
        summary: 'Choose whether the outcome should release funds to the seller or refund the buyer.',
        actionLabel: 'Resolve dispute',
        action: 'decision',
      },
      {
        title: 'Arkhe emits corresponding instruction',
        actor: 'Arkhe Core',
        statusBefore: 'DISPUTED',
        statusAfter: 'RELEASE_PENDING',
        summary: 'Arkhe creates an auditable PaymentInstruction for the selected outcome.',
        actionLabel: 'Emit instruction',
        action: 'resolveDispute',
      },
      {
        title: 'Financial executor confirms payout or refund',
        actor: 'Financial Executor',
        statusBefore: 'RELEASE_PENDING',
        statusAfter: 'COMPLETED',
        summary: 'The authorized executor confirms the chosen outcome.',
        actionLabel: 'Confirm execution',
        action: 'confirmPayoutOrRefund',
      },
      {
        title: 'Transaction completed',
        actor: 'Arkhe Core',
        statusBefore: 'COMPLETED',
        statusAfter: 'COMPLETED',
        summary: 'The final receipt is ready.',
        actionLabel: 'Show receipt',
        action: 'receipt',
      },
    ],
  },
};

const FLOW_PREVIEW = [
  ['Create transaction', 'Start the protected payment'],
  ['Buyer pays', 'The partner UI captures the payment intent'],
  ['Executor confirms', 'Funding is confirmed outside Arkhe'],
  ['Delivery or dispute', 'The commercial journey moves forward'],
  ['Arkhe emits instruction', 'A PaymentInstruction is created'],
  ['Executor confirms result', 'Payout or refund is finalized'],
];

function trim(value) {
  return String(value ?? '').trim();
}

function nowIso() {
  return new Date().toISOString();
}

function formatMoney(amountMinor, currency) {
  const minor = Number(amountMinor || 0);
  const major = Number.isFinite(minor) ? (minor / 100).toFixed(2) : String(amountMinor ?? '0');
  return `${currency || '-'} ${major}`;
}

function formatDateTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function friendlyStatus(status) {
  const labels = {
    PENDING_DEPOSIT: 'Waiting for funding confirmation',
    FUNDS_SECURED: 'Funds secured',
    DELIVERED: 'Delivery confirmed',
    RELEASE_PENDING: 'Release pending',
    REFUND_PENDING: 'Refund pending',
    COMPLETED: 'Completed',
    REFUNDED: 'Refunded',
    DISPUTED: 'In dispute',
    DISPUTE: 'In dispute',
  };

  return labels[status] || status || '-';
}

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = String(value ?? '');
  return div.innerHTML;
}

function parseQueryConfig() {
  const params = new URLSearchParams(window.location.search);
  return {
    baseUrl: params.get('baseUrl') || '',
    partnerId: params.get('partnerId') || '',
    apiKey: params.get('apiKey') || '',
    adminToken: params.get('adminToken') || '',
    providerCode: params.get('providerCode') || '',
  };
}

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function savePrefs(next) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

function resolveTheme(value) {
  return THEMES.find((entry) => entry.id === value)?.id || 'arkhe';
}

function buildApiClientConfig() {
  const prefs = loadPrefs();
  const query = parseQueryConfig();

  return {
    baseUrl: trim(query.baseUrl || prefs.baseUrl),
    partnerId: trim(query.partnerId || prefs.partnerId),
    apiKey: trim(query.apiKey || prefs.apiKey),
    adminToken: trim(query.adminToken || prefs.adminToken),
    providerCode: trim(query.providerCode || prefs.providerCode || 'SANDBOX_PSP'),
  };
}

const api = createProtectedPayApiClient(buildApiClientConfig());

const state = {
  screen: 'home',
  theme: resolveTheme(loadPrefs().theme),
  flow: 'release',
  stepIndex: 0,
  transaction: null,
  instruction: null,
  receipt: null,
  buyerPaid: false,
  buyerConfirmedDelivery: false,
  buyerRequestedRefund: false,
  notice: null,
  lastSource: 'demo-only',
  offline: !navigator.onLine,
};

const el = {
  body: document.body,
  apiDocsLink: document.getElementById('apiDocsLink'),
  resetButton: document.getElementById('resetButton'),
  connectivityBadge: document.getElementById('connectivityBadge'),
  themePicker: document.getElementById('themePicker'),
  homeCopy: document.getElementById('homeCopy'),
  flowPreview: document.getElementById('flowPreview'),
  screenHome: document.getElementById('screenHome'),
  screenFlow: document.getElementById('screenFlow'),
  screenDecision: document.getElementById('screenDecision'),
  screenReceipt: document.getElementById('screenReceipt'),
  stepCounter: document.getElementById('stepCounter'),
  stepTitle: document.getElementById('stepTitle'),
  statusPill: document.getElementById('statusPill'),
  amountValue: document.getElementById('amountValue'),
  actorValue: document.getElementById('actorValue'),
  summaryValue: document.getElementById('summaryValue'),
  beforeValue: document.getElementById('beforeValue'),
  afterValue: document.getElementById('afterValue'),
  sourceValue: document.getElementById('sourceValue'),
  primaryAction: document.getElementById('primaryAction'),
  secondaryAction: document.getElementById('secondaryAction'),
  decisionCounter: document.getElementById('decisionCounter'),
  decisionTitle: document.getElementById('decisionTitle'),
  decisionStatusPill: document.getElementById('decisionStatusPill'),
  decisionCopy: document.getElementById('decisionCopy'),
  resolveSellerButton: document.getElementById('resolveSellerButton'),
  resolveBuyerButton: document.getElementById('resolveBuyerButton'),
  receiptHeadline: document.getElementById('receiptHeadline'),
  receiptTitle: document.getElementById('receiptTitle'),
  receiptSummary: document.getElementById('receiptSummary'),
  receiptAmount: document.getElementById('receiptAmount'),
  receiptBuyer: document.getElementById('receiptBuyer'),
  receiptMerchant: document.getElementById('receiptMerchant'),
  receiptStatus: document.getElementById('receiptStatus'),
  receiptExecutorRef: document.getElementById('receiptExecutorRef'),
  receiptArkheRef: document.getElementById('receiptArkheRef'),
  receiptCompletedAt: document.getElementById('receiptCompletedAt'),
};

function setScreen(screen) {
  state.screen = screen;
  el.screenHome.classList.toggle('hidden', screen !== 'home');
  el.screenFlow.classList.toggle('hidden', screen !== 'flow');
  el.screenDecision.classList.toggle('hidden', screen !== 'decision');
  el.screenReceipt.classList.toggle('hidden', screen !== 'receipt');
}

function setTheme(themeId) {
  state.theme = resolveTheme(themeId);
  document.body.dataset.theme = state.theme;
  savePrefs({ ...loadPrefs(), theme: state.theme });
  renderThemePicker();
}

function renderThemePicker() {
  el.themePicker.innerHTML = THEMES.map((theme) => {
    const active = state.theme === theme.id ? 'true' : 'false';
    return `<button type="button" class="theme-chip" data-theme="${theme.id}" data-active="${active}">${escapeHtml(theme.label)}</button>`;
  }).join('');

  el.themePicker.querySelectorAll('[data-theme]').forEach((button) => {
    button.addEventListener('click', () => setTheme(button.getAttribute('data-theme')));
  });
}

function renderPreview() {
  el.flowPreview.innerHTML = FLOW_PREVIEW.map(
    ([title, description]) => `<li><strong>${escapeHtml(title)}</strong><span>${escapeHtml(description)}</span></li>`,
  ).join('');
}

function currentFlowDef() {
  return FLOW_DEFS[state.flow];
}

function currentStep() {
  return currentFlowDef().steps[state.stepIndex];
}

function buildDraft() {
  return {
    externalReference: `demo_${state.flow}_${Date.now()}`,
    amountMinor: '25000',
    currency: 'EUR',
    buyerReference: 'buyer_demo_001',
    sellerReference: 'merchant_demo_001',
    description: 'Protected Pay Demo transaction',
    escrowStrategy: 'STANDARD',
    providerCode: 'SANDBOX_PSP',
  };
}

function syncTransaction(result) {
  state.transaction = result.transaction;
  state.instruction = result.instruction || state.instruction;
  state.lastSource = result.source || state.lastSource;
  if (result.warning) {
    state.notice = 'Demo-only fallback';
  } else {
    state.notice = null;
  }
}

function buildReceipt() {
  const transaction = state.transaction;
  if (!transaction) return;

  const instruction = state.instruction || transaction.instructions?.slice(-1)[0] || null;
  const isRefunded = transaction.status === 'REFUNDED';
  state.receipt = {
    headline: isRefunded ? 'Transaction refunded' : 'Transaction completed',
    title: isRefunded ? 'Transaction refunded' : 'Transaction completed',
    summary: isRefunded
      ? 'Funds movement confirmed by the authorized financial executor. Arkhe Core orchestrated the escrow state, instruction and audit trail.'
      : 'Funds movement confirmed by the authorized financial executor. Arkhe Core orchestrated the escrow state, instruction and audit trail.',
    amount: formatMoney(transaction.amountMinor, transaction.currency),
    buyer: transaction.buyerReference,
    merchant: transaction.sellerReference,
    status: friendlyStatus(transaction.status),
    executorReference: instruction?.providerReference || transaction.financialExecutorReference || '-',
    arkheReference: transaction.arkheReference || transaction.id,
    completedAt: formatDateTime(transaction.completedAt || transaction.updatedAt || nowIso()),
  };
}

function renderReceipt() {
  if (!state.receipt) buildReceipt();
  if (!state.receipt) return;

  el.receiptHeadline.textContent = state.receipt.headline;
  el.receiptTitle.textContent = state.receipt.title;
  el.receiptSummary.textContent = state.receipt.summary;
  el.receiptAmount.textContent = state.receipt.amount;
  el.receiptBuyer.textContent = state.receipt.buyer;
  el.receiptMerchant.textContent = state.receipt.merchant;
  el.receiptStatus.textContent = state.receipt.status;
  el.receiptExecutorRef.textContent = state.receipt.executorReference;
  el.receiptArkheRef.textContent = state.receipt.arkheReference;
  el.receiptCompletedAt.textContent = state.receipt.completedAt;
}

function renderHome() {
  const mode = api.getMode();
  const copy = [
    'Experience a full escrow transaction from creation to completion.',
    'Arkhe orchestrates escrow states and instructions.',
    'The financial executor confirms and performs money movement.',
  ];

  el.homeCopy.textContent = copy.join(' ');
  el.apiDocsLink.href = buildApiDocsLink();
  el.connectivityBadge.textContent = state.offline ? 'Offline' : mode === 'demo-only' ? 'Demo-only' : 'Connected';
}

function renderFlow() {
  const flow = currentFlowDef();
  const step = currentStep();
  const total = flow.steps.length;

  el.stepCounter.textContent = `Step ${state.stepIndex + 1} of ${total}`;
  el.stepTitle.textContent = step.title;
  el.statusPill.textContent = state.transaction?.status || step.statusBefore;
  el.amountValue.textContent = state.transaction ? formatMoney(state.transaction.amountMinor, state.transaction.currency) : formatMoney('25000', 'EUR');
  el.actorValue.textContent = step.actor;
  el.summaryValue.textContent = step.summary;
  el.beforeValue.textContent = step.statusBefore;
  el.afterValue.textContent = step.statusAfter;
  el.sourceValue.textContent = `${state.lastSource === 'sandbox' ? 'Sandbox' : state.lastSource === 'backend' ? 'Backend' : 'Demo-only'} state`;
  el.primaryAction.textContent = step.actionLabel;

  const isDecision = step.action === 'decision';
  el.secondaryAction.classList.toggle('hidden', !isDecision);
  el.secondaryAction.textContent = 'Refund buyer';
  el.primaryAction.classList.toggle('hidden', step.action === 'receipt');
}

function renderDecision() {
  const flow = currentFlowDef();
  const step = currentStep();
  el.decisionCounter.textContent = `Step ${state.stepIndex + 1} of ${flow.steps.length}`;
  el.decisionTitle.textContent = step.title;
  el.decisionStatusPill.textContent = state.transaction?.status || 'DISPUTED';
  el.decisionCopy.textContent = step.summary;
}

function render() {
  document.body.dataset.theme = state.theme;
  renderThemePicker();
  renderHome();
  renderPreview();

  if (state.screen === 'home') {
    setScreen('home');
  } else if (state.screen === 'flow') {
    setScreen('flow');
    renderFlow();
  } else if (state.screen === 'decision') {
    setScreen('decision');
    renderDecision();
  } else {
    setScreen('receipt');
    renderReceipt();
  }

  if (state.notice) {
    el.connectivityBadge.textContent = state.notice;
  }
}

function buildApiDocsLink() {
  const prefs = loadPrefs();
  if (prefs.baseUrl || parseQueryConfig().baseUrl) {
    const base = trim(parseQueryConfig().baseUrl || prefs.baseUrl).replace(/\/+$/u, '');
    return `${base}/docs`;
  }

  return '/api/v1/docs';
}

function persistRuntimeConfig() {
  const prefs = loadPrefs();
  savePrefs({
    ...prefs,
    theme: state.theme,
  });
}

function resetDemo() {
  state.screen = 'home';
  state.flow = 'release';
  state.stepIndex = 0;
  state.transaction = null;
  state.instruction = null;
  state.receipt = null;
  state.buyerPaid = false;
  state.buyerConfirmedDelivery = false;
  state.buyerRequestedRefund = false;
  state.notice = null;
  state.lastSource = 'demo-only';
  render();
}

async function startFlow(flowId) {
  state.flow = flowId;
  state.stepIndex = 0;
  state.transaction = null;
  state.instruction = null;
  state.receipt = null;
  state.notice = null;
  state.lastSource = api.getMode();
  state.screen = 'flow';
  render();
}

async function runStep() {
  const step = currentStep();
  const stepId = step.action;
  const flow = currentFlowDef();

  if (stepId === 'receipt') {
    buildReceipt();
    state.screen = 'receipt';
    render();
    return;
  }

  if (stepId === 'createTransaction') {
    const result = await api.createTransaction(buildDraft());
    syncTransaction(result);
  } else if (stepId === 'buyerPays') {
    const result = await api.buyerPays(state.transaction);
    syncTransaction(result);
  } else if (stepId === 'confirmFunding') {
    const result = await api.confirmFunding(state.transaction);
    syncTransaction(result);
  } else if (stepId === 'markDelivered') {
    const result = await api.markDelivered(state.transaction, { reason: 'Delivered in the Protected Pay Demo.' });
    syncTransaction(result);
  } else if (stepId === 'confirmDelivery') {
    const result = await api.confirmDelivery(state.transaction);
    syncTransaction(result);
  } else if (stepId === 'emitReleaseInstruction') {
    const result = await api.emitReleaseInstruction(state.transaction);
    syncTransaction(result);
  } else if (stepId === 'confirmPayout') {
    const result = await api.confirmPayout(state.transaction, state.instruction);
    syncTransaction(result);
  } else if (stepId === 'buyerRequestsRefund') {
    const result = await api.buyerRequestsRefund(state.transaction);
    syncTransaction(result);
  } else if (stepId === 'emitRefundInstruction') {
    const result = await api.emitRefundInstruction(state.transaction);
    syncTransaction(result);
  } else if (stepId === 'confirmRefund') {
    const result = await api.confirmRefund(state.transaction, state.instruction);
    syncTransaction(result);
  } else if (stepId === 'openDispute') {
    const result = await api.openDispute(state.transaction, {
      category: 'ITEM_NOT_RECEIVED',
      reason: 'Buyer opened the dispute from the demo flow.',
    });
    syncTransaction(result);
  } else if (stepId === 'resolveDispute') {
    state.screen = 'decision';
    render();
    return;
  } else if (stepId === 'confirmPayoutOrRefund') {
    const result =
      state.transaction?.status === 'REFUND_PENDING'
        ? await api.confirmRefund(state.transaction, state.instruction)
        : await api.confirmPayout(state.transaction, state.instruction);
    syncTransaction(result);
  }

  if (flow.steps[state.stepIndex + 1]) {
    state.stepIndex += 1;
  }

  if (flow.steps[state.stepIndex]?.action === 'decision') {
    state.screen = 'decision';
  } else if (flow.steps[state.stepIndex]?.action === 'receipt') {
    buildReceipt();
    state.screen = 'receipt';
  } else {
    state.screen = 'flow';
  }

  if (state.transaction?.status === 'COMPLETED' || state.transaction?.status === 'REFUNDED') {
    buildReceipt();
  }

  render();
}

async function resolveDispute(resolution) {
  const result = await api.resolveDispute(state.transaction, {
    resolution,
    decisionSummary:
      resolution === 'REFUND'
        ? 'Refund selected to protect the buyer.'
        : 'Release selected after the dispute review.',
  });
  syncTransaction(result);
  state.stepIndex += 2;
  state.screen = 'flow';
  render();
}

function bindEvents() {
  el.resetButton.addEventListener('click', resetDemo);

  document.querySelectorAll('[data-flow]').forEach((button) => {
    button.addEventListener('click', () => {
      void startFlow(button.getAttribute('data-flow'));
    });
  });

  el.primaryAction.addEventListener('click', () => {
    void runStep();
  });

  el.secondaryAction.addEventListener('click', () => {
    void runStep();
  });

  el.resolveSellerButton.addEventListener('click', () => {
    void resolveDispute('RELEASE');
  });

  el.resolveBuyerButton.addEventListener('click', () => {
    void resolveDispute('REFUND');
  });

  window.addEventListener('online', () => {
    state.offline = false;
    render();
  });

  window.addEventListener('offline', () => {
    state.offline = true;
    render();
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./service-worker.js').catch(() => {});
}

function initialize() {
  document.body.dataset.theme = state.theme;
  persistRuntimeConfig();
  bindEvents();
  render();
  registerServiceWorker();
}

initialize();
