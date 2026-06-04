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
  adminToken?: string;
  fetchImpl?: typeof fetch;
};

export class ArkheClient {
  private readonly baseUrl: string;
  private readonly partnerId: string;
  private readonly apiKey: string;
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
        this.request<PaymentInstructionResponseDto>('POST', `/admin/escrows/${encodeURIComponent(transactionId)}/resolve-dispute`, {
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
    };
  }

  private buildIdempotencyKey(prefix: string): string {
    const random = this.tryRandomUuid() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${random}`;
  }

  private tryRandomUuid(): string | null {
    const globalCrypto = (globalThis as unknown as { crypto?: Crypto }).crypto;
    if (globalCrypto?.randomUUID) {
      return globalCrypto.randomUUID();
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const nodeCrypto = require('crypto') as { randomUUID?: () => string };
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
    options?: {
      headers?: Record<string, string>;
      body?: unknown;
      admin?: boolean;
    },
  ): Promise<T> {
    const url = `${this.baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(options?.headers ?? {}),
    };

    if (options?.admin) {
      if (!this.adminToken) {
        throw new Error('Admin token não configurado. Use client.admin.setToken(token).');
      }
      headers.Authorization = `Bearer ${this.adminToken}`;
    } else {
      headers['x-partner-id'] = this.partnerId;
      headers['x-api-key'] = this.apiKey;
    }

    let body: string | undefined;
    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const response = await this.fetchImpl(url, {
      method,
      headers,
      body,
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const payloadText = await response.text();
    const payload = isJson && payloadText ? (JSON.parse(payloadText) as unknown) : payloadText;

    if (!response.ok) {
      const apiError = payload as Partial<ArkheApiError>;
      if (apiError?.error?.message) {
        throw new Error(apiError.error.message);
      }
      throw new Error(`HTTP ${response.status} ao chamar ${method} ${path}`);
    }

    return payload as T;
  }
}
