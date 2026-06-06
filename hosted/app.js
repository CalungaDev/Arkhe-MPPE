const SESSION_FIXTURES = {
  'demo-buyer-001': {
    sessionId: 'demo-buyer-001',
    token: 'demo-token-buyer-001',
    brand: {
      name: 'PSP Exemplo',
      primaryColor: '#0f766e',
    },
    actorType: 'buyer',
    amountMinor: 450000,
    currency: 'AOA',
    description: 'Pagamento protegido para compra de equipamento',
    counterpartyLabel: 'Mercante Exemplo',
    publicStatus: 'Pagamento confirmado',
    expiresAt: '2026-12-31T23:59:59Z',
    returnUrl: 'pspapp://protected-payment/complete',
    allowedActions: ['mark_delivered', 'open_dispute'],
    timeline: [
      { title: 'Criado', copy: 'O pagamento protegido foi iniciado.' },
      { title: 'Aguardando pagamento', copy: 'O PSP ainda estava a executar a autorização financeira.' },
      { title: 'Pagamento confirmado', copy: 'O PSP confirmou a execução financeira.' },
    ],
  },
  'demo-seller-001': {
    sessionId: 'demo-seller-001',
    token: 'demo-token-seller-001',
    brand: {
      name: 'PSP Exemplo',
      primaryColor: '#0f766e',
    },
    actorType: 'seller',
    amountMinor: 850000,
    currency: 'AOA',
    description: 'Serviço protegido com prova pública de entrega',
    counterpartyLabel: 'Comprador Exemplo',
    publicStatus: 'Aguardando entrega',
    expiresAt: '2026-12-31T23:59:59Z',
    returnUrl: 'pspapp://protected-payment/complete',
    allowedActions: ['mark_delivered', 'request_release', 'open_dispute'],
    timeline: [
      { title: 'Criado', copy: 'A sessão hospedada foi aberta pelo PSP.' },
      { title: 'Pagamento confirmado', copy: 'A instrução de funding foi validada.' },
      { title: 'Aguardando entrega', copy: 'A parte comercial pode agora cumprir a entrega.' },
    ],
  },
};

function qs(name) {
  return new URLSearchParams(window.location.search).get(name);
}

function money(value, currency) {
  const normalized = Number(value || 0) / 100;
  return `${currency || '-'} ${normalized.toFixed(2)}`;
}

function toList(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  return String(value)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = String(value ?? '');
  return div.innerHTML;
}

function parseContext(raw) {
  if (!raw) return null;

  try {
    const decoded = raw.includes('{') ? raw : atob(raw.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

function formatDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function isExpired(expiresAt) {
  if (!expiresAt) return true;
  const expiry = new Date(expiresAt);
  return Number.isNaN(expiry.getTime()) || expiry.getTime() <= Date.now();
}

function buildSession() {
  const sessionId = qs('sessionId') || window.location.pathname.split('/').filter(Boolean).slice(-1)[0] || '';
  const token = qs('token');
  const context = parseContext(qs('context'));
  const fixture = SESSION_FIXTURES[sessionId];
  const source = context || fixture || null;

  if (!source) {
    return { error: 'invalid', message: 'This session is not recognized.' };
  }

  const expiresAt = qs('expiresAt') || source.expiresAt || null;
  const expectedToken = source.token || source.publicToken || null;
  const tokenOk = expectedToken ? token === expectedToken : Boolean(token);
  const safeAllowedActions = toList(qs('allowedActions') || source.allowedActions);
  const returnUrl = qs('returnUrl') || source.returnUrl || '';

  if (!tokenOk || isExpired(expiresAt)) {
    return {
      error: 'expired',
      message: 'This session expired. Return to your provider app to continue.',
    };
  }

  return {
    sessionId,
    token,
    brandName: source.brand?.name || qs('brandName') || 'Arkhe Hosted WebView',
    primaryColor: source.brand?.primaryColor || qs('primaryColor') || '#0f766e',
    actorType: qs('actorType') || source.actorType || 'buyer',
    amountMinor: Number(qs('amountMinor') || source.amountMinor || 0),
    currency: qs('currency') || source.currency || 'AOA',
    description: qs('description') || source.description || 'Pagamento protegido',
    counterpartyLabel: qs('counterpartyLabel') || source.counterpartyLabel || 'Counterparty',
    publicStatus: qs('publicStatus') || source.publicStatus || 'Criado',
    expiresAt,
    returnUrl,
    allowedActions: safeAllowedActions.length ? safeAllowedActions : ['open_dispute'],
    timeline: source.timeline || [],
  };
}

const el = {
  brandName: document.getElementById('brandName'),
  brandCopy: document.getElementById('brandCopy'),
  sessionBadge: document.getElementById('sessionBadge'),
  returnButton: document.getElementById('returnButton'),
  openReturnButton: document.getElementById('openReturnButton'),
  loadingScreen: document.getElementById('loadingScreen'),
  errorScreen: document.getElementById('errorScreen'),
  errorTitle: document.getElementById('errorTitle'),
  errorCopy: document.getElementById('errorCopy'),
  statusScreen: document.getElementById('statusScreen'),
  statusTitle: document.getElementById('statusTitle'),
  statusPill: document.getElementById('statusPill'),
  amountValue: document.getElementById('amountValue'),
  descriptionValue: document.getElementById('descriptionValue'),
  counterpartyValue: document.getElementById('counterpartyValue'),
  actorValue: document.getElementById('actorValue'),
  expiresValue: document.getElementById('expiresValue'),
  sessionValue: document.getElementById('sessionValue'),
  actionsRow: document.getElementById('actionsRow'),
  timelineList: document.getElementById('timelineList'),
  returnCopy: document.getElementById('returnCopy'),
};

const ACTION_LABELS = {
  view_status: 'View status',
  view_proof: 'View proof',
  mark_delivered: 'Confirm delivery',
  request_release: 'Request release',
  request_refund: 'Request refund',
  open_dispute: 'Open dispute',
};

const ACTION_NEXT_STATUS = {
  mark_delivered: 'Entrega confirmada',
  request_release: 'Liberação solicitada',
  request_refund: 'Reembolso solicitado',
  open_dispute: 'Em disputa',
};

const state = {
  session: null,
};

function setVisible(screen) {
  el.loadingScreen.classList.toggle('hidden', screen !== 'loading');
  el.errorScreen.classList.toggle('hidden', screen !== 'error');
  el.statusScreen.classList.toggle('hidden', screen !== 'status');
}

function renderTimeline(entries) {
  el.timelineList.innerHTML = entries
    .map(
      (entry) => `
        <li>
          <strong>${escapeHtml(entry.title)}</strong>
          <p class="body-copy">${escapeHtml(entry.copy)}</p>
        </li>
      `,
    )
    .join('');
}

function renderActions(session) {
  const actions = session.allowedActions || [];
  el.actionsRow.innerHTML = actions
    .map(
      (action) => `
        <button type="button" class="action-chip" data-action="${escapeHtml(action)}">${escapeHtml(
          ACTION_LABELS[action] || action,
        )}</button>
      `,
    )
    .join('');

  el.actionsRow.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.getAttribute('data-action');
      if (!action) return;

      const nextLabel = ACTION_NEXT_STATUS[action] || null;
      state.session = {
        ...state.session,
        publicStatus: nextLabel || state.session.publicStatus,
        timeline: [
          ...(state.session.timeline || []),
          {
            title: nextLabel || (ACTION_LABELS[action] || action),
            copy: `Action captured locally for the hosted surface prototype: ${ACTION_LABELS[action] || action}.`,
          },
        ],
      };
      renderStatus();
    });
  });
}

function renderStatus() {
  const session = state.session;
  if (!session) return;

  document.documentElement.style.setProperty('--accent', session.primaryColor || '#0f766e');
  el.brandName.textContent = session.brandName;
  el.brandCopy.textContent =
    'A mobile-first protected payment surface opened inside a PSP app or portal.';
  el.statusTitle.textContent = 'Protected payment';
  el.statusPill.textContent = session.publicStatus;
  el.amountValue.textContent = money(session.amountMinor, session.currency);
  el.descriptionValue.textContent = session.description;
  el.counterpartyValue.textContent = session.counterpartyLabel;
  el.actorValue.textContent = session.actorType;
  el.expiresValue.textContent = formatDate(session.expiresAt);
  el.sessionValue.textContent = session.sessionId;
  el.sessionBadge.textContent = 'Session valid';
  el.returnCopy.textContent = session.returnUrl
    ? 'The PSP remains responsible for login, authentication and financial execution.'
    : 'No return URL was supplied. Use the host app controls to continue.';
  el.returnButton.classList.toggle('hidden', !session.returnUrl);
  el.openReturnButton.disabled = !session.returnUrl;
  renderTimeline(session.timeline || []);
  renderActions(session);
  setVisible('status');
}

function renderError(kind, message) {
  el.sessionBadge.textContent = 'Session invalid';
  el.errorTitle.textContent = kind === 'expired' ? 'This session expired.' : 'Invalid hosted session.';
  el.errorCopy.textContent = message;
  setVisible('error');
}

function bindReturnButton() {
  const openReturn = () => {
    const session = state.session;
    if (!session?.returnUrl) return;
    window.location.href = session.returnUrl;
  };

  el.returnButton.addEventListener('click', openReturn);
  el.openReturnButton.addEventListener('click', openReturn);
}

function initialize() {
  const session = buildSession();

  setVisible('loading');
  bindReturnButton();

  window.setTimeout(() => {
    if (session.error) {
      renderError(session.error, session.message);
      return;
    }

    state.session = session;
    renderStatus();
  }, 250);
}

initialize();
