export class ArkheClient {
  constructor(options) {
    this.baseUrl = String(options.baseUrl ?? '').replace(/\/+$/g, '');
    this.partnerId = String(options.partnerId ?? '');
    this.apiKey = String(options.apiKey ?? '');
    this.adminToken = options.adminToken ? String(options.adminToken) : undefined;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

    this.escrows = {
      create: (dto, input) =>
        this.request('POST', '/escrows', {
          headers: {
            'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-create'),
          },
          body: dto,
        }),
      getById: (id) => this.request('GET', `/escrows/${encodeURIComponent(id)}`),
      markDispatched: (id, dto) =>
        this.request('POST', `/escrows/${encodeURIComponent(id)}/mark-dispatched`, { body: dto ?? {} }),
      markDelivered: (id, dto) =>
        this.request('POST', `/escrows/${encodeURIComponent(id)}/mark-delivered`, { body: dto ?? {} }),
      requestRelease: (id, input) =>
        this.request('POST', `/escrows/${encodeURIComponent(id)}/request-release`, {
          headers: {
            'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-release'),
          },
          body: input?.provider ? { provider: input.provider } : {},
        }),
      requestRefund: (id, input) =>
        this.request('POST', `/escrows/${encodeURIComponent(id)}/request-refund`, {
          headers: {
            'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-refund'),
          },
          body: input?.provider ? { provider: input.provider } : {},
        }),
      openDispute: (id, dto) =>
        this.request('POST', `/escrows/${encodeURIComponent(id)}/open-dispute`, {
          body: dto,
        }),
      getInstructions: (id) => this.request('GET', `/escrows/${encodeURIComponent(id)}/payment-instructions`),
      getLedger: (id) => this.request('GET', `/escrows/${encodeURIComponent(id)}/ledger`),
    };

    this.admin = {
      setToken: (token) => {
        this.adminToken = String(token ?? '');
      },
      login: (dto) =>
        this.request('POST', '/admin/auth/login', {
          body: dto,
        }),
      createPartner: (dto) =>
        this.request('POST', '/admin/partners', {
          admin: true,
          body: dto,
        }),
      simulateSandboxInstruction: (paymentInstructionId, action, dto) =>
        this.request('POST', `/admin/sandbox/psp/instructions/${encodeURIComponent(paymentInstructionId)}/${action}`, {
          admin: true,
          body: {
            reason: dto?.reason ?? 'Simulacao controlada de confirmacao PSP em sandbox.',
            ...(dto?.providerEventId ? { providerEventId: dto.providerEventId } : {}),
          },
        }),
      resolveDispute: (transactionId, dto, input) =>
        this.request('POST', `/admin/escrows/${encodeURIComponent(transactionId)}/resolve-dispute`, {
          admin: true,
          headers: {
            'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('dispute-resolve'),
          },
          body: dto,
        }),
      resetDeliveryOtpLock: (transactionId, dto) =>
        this.request('POST', `/admin/escrows/${encodeURIComponent(transactionId)}/reset-delivery-otp-lock`, {
          admin: true,
          body: dto,
        }),
      ops: {
        dashboard: () => this.request('GET', '/admin/ops/dashboard', { admin: true }),
        alerts: () => this.request('GET', '/admin/ops/alerts', { admin: true }),
        inspectionWindow: (query) => {
          const params = new URLSearchParams();
          if (query?.partnerId) params.set('partnerId', query.partnerId);
          if (query?.page !== undefined) params.set('page', String(query.page));
          if (query?.pageSize !== undefined) params.set('pageSize', String(query.pageSize));
          const suffix = params.toString() ? `?${params.toString()}` : '';
          return this.request('GET', `/admin/ops/inspection-window${suffix}`, { admin: true });
        },
        outboxDeadLetter: (take, partnerId) => {
          const params = new URLSearchParams();
          if (take !== undefined) params.set('take', String(take));
          if (partnerId) params.set('partnerId', partnerId);
          const suffix = params.toString() ? `?${params.toString()}` : '';
          return this.request('GET', `/admin/outbox/dead-letter${suffix}`, { admin: true });
        },
        retryOutboxDeadLetter: (id) =>
          this.request('POST', `/admin/outbox/${encodeURIComponent(id)}/retry`, { admin: true }),
        inboxDeadLetter: (take, partnerId) => {
          const params = new URLSearchParams();
          if (take !== undefined) params.set('take', String(take));
          if (partnerId) params.set('partnerId', partnerId);
          const suffix = params.toString() ? `?${params.toString()}` : '';
          return this.request('GET', `/admin/inbox/dead-letter${suffix}`, { admin: true });
        },
        retryInboxDeadLetter: (id) =>
          this.request('POST', `/admin/inbox/${encodeURIComponent(id)}/retry`, { admin: true }),
        reconciliationRuns: (query) => {
          const params = new URLSearchParams();
          if (query?.partnerId) params.set('partnerId', query.partnerId);
          if (query?.providerCode) params.set('providerCode', query.providerCode);
          if (query?.status) params.set('status', query.status);
          if (query?.take !== undefined) params.set('take', String(query.take));
          const suffix = params.toString() ? `?${params.toString()}` : '';
          return this.request('GET', `/admin/reconciliation/runs${suffix}`, { admin: true });
        },
        reconciliationItems: (query) => {
          const params = new URLSearchParams();
          if (query?.severity) params.set('severity', query.severity);
          if (query?.mismatchType) params.set('mismatchType', query.mismatchType);
          if (query?.status) params.set('status', query.status);
          if (query?.take !== undefined) params.set('take', String(query.take));
          const suffix = params.toString() ? `?${params.toString()}` : '';
          return this.request('GET', `/admin/reconciliation/items${suffix}`, { admin: true });
        },
        resolveReconciliationItem: (id, dto) =>
          this.request('POST', `/admin/reconciliation/items/${encodeURIComponent(id)}/resolve`, {
            admin: true,
            body: dto,
          }),
      },
    };
    this.observability = {
      live: () => this.request('GET', '/ops/health/live'),
      ready: (internalApiKey) =>
        this.request('GET', '/ops/health/ready', {
          headers: {
            'x-internal-api-key': internalApiKey,
          },
        }),
      metrics: (internalApiKey) =>
        this.request('GET', '/ops/metrics', {
          headers: {
            'x-internal-api-key': internalApiKey,
          },
        }),
    };
    this.demoWebhooks = {
      list: () => this.request('GET', '/demo/webhooks/arkhe'),
    };
  }

  buildIdempotencyKey(prefix) {
    const randomUuid = this.tryRandomUuid();
    if (randomUuid) {
      return `${prefix}-${randomUuid}`;
    }

    return `${prefix}-${Date.now()}${Math.random().toString(16).slice(2)}`;
  }

  tryRandomUuid() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return null;
  }

  async request(method, path, options) {
    const url = `${this.baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
    const headers = {
      Accept: 'application/json',
      ...(options?.headers ?? {}),
    };

    if (options?.admin) {
      if (!this.adminToken) {
        throw new Error('Admin token não configurado. Configure o adminToken no playground.');
      }
      headers.Authorization = `Bearer ${this.adminToken}`;
    } else {
      headers['x-partner-id'] = this.partnerId;
      headers['x-api-key'] = this.apiKey;
    }

    let body;
    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const response = await this.fetchImpl(url, { method, headers, body });
    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const payloadText = await response.text();
    const payload = isJson && payloadText ? JSON.parse(payloadText) : payloadText;

    if (!response.ok) {
      const apiError = payload;
      const error = new Error(apiError?.error?.message ?? `HTTP ${response.status} ao chamar ${method} ${path}`);
      error.statusCode = response.status;
      error.code = apiError?.error?.code ?? `HTTP_${response.status}`;
      error.requestPath = path;
      error.requestMethod = method;
      throw error;
    }

    return payload;
  }
}
