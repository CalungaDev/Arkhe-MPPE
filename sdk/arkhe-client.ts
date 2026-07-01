import type {
  ArkheApiError,
  CreateEscrowDto,
  EscrowResponseDto,
  LedgerEntryResponseDto,
  MarkDeliveredDto,
  MarkDispatchedDto,
  OpenDisputeDto,
  PaymentInstructionResponseDto,
  RequestRefundInput,
  RequestReleaseInput,
  ResetDeliveryOtpLockDto,
  ResolveDisputeDto,
  SandboxInstructionAction,
  SandboxInstructionActionDto,
} from './types';

type ArkheClientOptions = {
  baseUrl: string;
  partnerId: string;
  apiKey: string;
  signingSecret: string;
  adminToken?: string;
  fetchImpl?: typeof fetch;
};

type RequestOptions = {
  headers?: Record<string, string>;
  body?: unknown;
  admin?: boolean;
};

type NodeCrypto = {
  randomUUID?: () => string;
  createHash: (algorithm: string) => {
    update: (data: string, inputEncoding?: 'utf8') => {
      digest: (encoding: 'hex') => string;
    };
  };
  createHmac: (algorithm: string, key: string) => {
    update: (data: string, inputEncoding?: 'utf8') => {
      digest: (encoding: 'hex') => string;
    };
  };
};

export class ArkheClient {
  private readonly baseUrl: string;
  private readonly partnerId: string;
  private readonly apiKey: string;
  private readonly signingSecret: string;
  private adminToken?: string;
  private readonly fetchImpl: typeof fetch;

  readonly escrows: {
    create: (dto: CreateEscrowDto, input?: { idempotencyKey?: string }) => Promise<EscrowResponseDto>;
    getById: (id: string) => Promise<EscrowResponseDto>;
    markDispatched: (id: string, dto?: MarkDispatchedDto) => Promise<EscrowResponseDto>;
    markDelivered: (id: string, dto?: MarkDeliveredDto) => Promise<EscrowResponseDto>;
    requestRelease: (id: string, input?: RequestReleaseInput) => Promise<PaymentInstructionResponseDto>;
    requestRefund: (id: string, input?: RequestRefundInput) => Promise<PaymentInstructionResponseDto>;
    openDispute: (id: string, dto: OpenDisputeDto) => Promise<EscrowResponseDto>;
    getInstructions: (id: string) => Promise<PaymentInstructionResponseDto[]>;
    getLedger: (id: string) => Promise<LedgerEntryResponseDto[]>;
  };

  readonly admin: {
    setToken: (token: string) => void;
    simulateSandboxInstruction: (
      paymentInstructionId: string,
      action: SandboxInstructionAction,
      dto?: SandboxInstructionActionDto,
    ) => Promise<unknown>;
    resolveDispute: (
      transactionId: string,
      dto: ResolveDisputeDto,
      input?: { idempotencyKey?: string },
    ) => Promise<PaymentInstructionResponseDto>;
    resetDeliveryOtpLock: (transactionId: string, dto: ResetDeliveryOtpLockDto) => Promise<unknown>;
  };

  constructor(options: ArkheClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/g, '');
    this.partnerId = options.partnerId;
    this.apiKey = options.apiKey;
    this.signingSecret = options.signingSecret;
    this.adminToken = options.adminToken;
    this.fetchImpl = options.fetchImpl ?? fetch;

    this.escrows = {
      create: (dto, input) =>
        this.request<EscrowResponseDto>('POST', '/escrows', {
          headers: {
            'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-create'),
          },
          body: dto,
        }),

      getById: (id) =>
        this.request<EscrowResponseDto>('GET', `/escrows/${encodeURIComponent(id)}`),

      markDispatched: (id, dto) =>
        this.request<EscrowResponseDto>('POST', `/escrows/${encodeURIComponent(id)}/mark-dispatched`, {
          body: dto ?? {},
        }),

      markDelivered: (id, dto) =>
        this.request<EscrowResponseDto>('POST', `/escrows/${encodeURIComponent(id)}/mark-delivered`, {
          body: dto ?? {},
        }),

      requestRelease: (id, input) =>
        this.request<PaymentInstructionResponseDto>('POST', `/escrows/${encodeURIComponent(id)}/request-release`, {
          headers: {
            'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-release'),
          },
          body: input?.provider ? { provider: input.provider } : {},
        }),

      requestRefund: (id, input) =>
        this.request<PaymentInstructionResponseDto>('POST', `/escrows/${encodeURIComponent(id)}/request-refund`, {
          headers: {
            'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-refund'),
          },
          body: input?.provider ? { provider: input.provider } : {},
        }),

      openDispute: (id, dto) =>
        this.request<EscrowResponseDto>('POST', `/escrows/${encodeURIComponent(id)}/open-dispute`, {
          body: dto,
        }),

      getInstructions: (id) =>
        this.request<PaymentInstructionResponseDto[]>(
          'GET',
          `/escrows/${encodeURIComponent(id)}/payment-instructions`,
        ),

      getLedger: (id) =>
        this.request<LedgerEntryResponseDto[]>(
          'GET',
          `/escrows/${encodeURIComponent(id)}/ledger`,
        ),
    };

    this.admin = {
      setToken: (token) => {
        this.adminToken = token;
      },

      simulateSandboxInstruction: (paymentInstructionId, action, dto) =>
        this.request('POST', `/admin/sandbox/psp/instructions/${encodeURIComponent(paymentInstructionId)}/${action}`, {
          admin: true,
          body: {
            reason: dto?.reason ?? 'Simulacao controlada de confirmacao PSP em sandbox.',
            ...(dto?.providerEventId ? { providerEventId: dto.providerEventId } : {}),
          },
        }),

      resolveDispute: (transactionId, dto, input) =>
        this.request<PaymentInstructionResponseDto>(
          'POST',
          `/admin/escrows/${encodeURIComponent(transactionId)}/resolve-dispute`,
          {
            admin: true,
            headers: {
              'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('dispute-resolve'),
            },
            body: dto,
          },
        ),

      resetDeliveryOtpLock: (transactionId, dto) =>
        this.request('POST', `/admin/escrows/${encodeURIComponent(transactionId)}/reset-delivery-otp-lock`, {
          admin: true,
          body: dto,
        }),
    };
  }

  private buildIdempotencyKey(prefix: string): string {
    const random = this.tryRandomUuid() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${random}`;
  }

  private tryRandomUuid(): string | null {
    const globalCrypto = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;

    if (typeof globalCrypto?.randomUUID === 'function') {
      return globalCrypto.randomUUID();
    }

    try {
      const nodeCrypto = this.loadNodeCrypto();

      if (typeof nodeCrypto.randomUUID === 'function') {
        return nodeCrypto.randomUUID();
      }
    } catch {
      // ignore
    }

    return null;
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    options?: RequestOptions,
  ): Promise<T> {
    const url = `${this.baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(options?.headers ?? {}),
    };

    let body = '';

    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    if (options?.admin) {
      if (!this.adminToken) {
        throw new Error('Admin token nao configurado. Use client.admin.setToken(token).');
      }

      headers.Authorization = `Bearer ${this.adminToken}`;
    } else {
      headers['x-partner-id'] = this.partnerId;
      headers['x-api-key'] = this.apiKey;

      Object.assign(
        headers,
        this.buildPartnerSignatureHeaders({
          method,
          url,
          rawBody: body,
        }),
      );
    }

    const response = await this.fetchImpl(url, {
      method,
      headers,
      body: body || undefined,
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const payloadText = await response.text();

    let payload: unknown = payloadText;

    if (isJson && payloadText) {
      try {
        payload = JSON.parse(payloadText) as unknown;
      } catch {
        payload = payloadText;
      }
    }

    if (!response.ok) {
      const apiError = payload as Partial<ArkheApiError>;

      if (apiError?.error?.message) {
        throw new Error(apiError.error.message);
      }

      throw new Error(`HTTP ${response.status} ao chamar ${method} ${path}`);
    }

    return payload as T;
  }

  private buildPartnerSignatureHeaders(input: {
    method: 'GET' | 'POST';
    url: string;
    rawBody: string;
  }): Record<string, string> {
    const parsedUrl = new URL(input.url);
    const canonicalPath = parsedUrl.pathname || '/';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = this.buildNonce();
    const rawBodyHash = this.sha256Hex(input.rawBody);

    const signedPayload = [
      input.method.toUpperCase(),
      canonicalPath,
      timestamp,
      nonce,
      rawBodyHash,
    ].join('\n');

    const signatureHex = this.hmacSha256Hex(this.signingSecret, signedPayload);

    return {
      'x-timestamp': timestamp,
      'x-nonce': nonce,
      'x-signature': `v1=${signatureHex}`,
    };
  }

  private buildNonce(): string {
    return this.tryRandomUuid() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  private sha256Hex(payload: string): string {
    const nodeCrypto = this.loadNodeCrypto();
    return nodeCrypto.createHash('sha256').update(payload, 'utf8').digest('hex');
  }

  private hmacSha256Hex(secret: string, payload: string): string {
    const nodeCrypto = this.loadNodeCrypto();
    return nodeCrypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  }

  private loadNodeCrypto(): NodeCrypto {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      return require('crypto') as NodeCrypto;
    } catch {
      throw new Error(
        'Ambiente sem crypto Node.js. Use ArkheClient apenas no backend do parceiro/PSP, nunca em frontend publico.',
      );
    }
  }
}
