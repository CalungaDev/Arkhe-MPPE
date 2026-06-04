"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ArkheClient = void 0;
class ArkheClient {
    constructor(options) {
        this.baseUrl = options.baseUrl.replace(/\/+$/g, '');
        this.partnerId = options.partnerId;
        this.apiKey = options.apiKey;
        this.adminToken = options.adminToken;
        this.fetchImpl = options.fetchImpl ?? fetch;
        this.escrows = {
            create: (dto, input) => this.request('POST', '/escrows', {
                headers: {
                    'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-create'),
                },
                body: dto,
            }),
            getById: (id) => this.request('GET', `/escrows/${encodeURIComponent(id)}`),
            markDispatched: (id, dto) => this.request('POST', `/escrows/${encodeURIComponent(id)}/mark-dispatched`, {
                body: dto ?? {},
            }),
            markDelivered: (id, dto) => this.request('POST', `/escrows/${encodeURIComponent(id)}/mark-delivered`, {
                body: dto ?? {},
            }),
            requestRelease: (id, input) => this.request('POST', `/escrows/${encodeURIComponent(id)}/request-release`, {
                headers: {
                    'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-release'),
                },
                body: input?.provider ? { provider: input.provider } : {},
            }),
            requestRefund: (id, input) => this.request('POST', `/escrows/${encodeURIComponent(id)}/request-refund`, {
                headers: {
                    'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('escrow-refund'),
                },
                body: input?.provider ? { provider: input.provider } : {},
            }),
            openDispute: (id, dto) => this.request('POST', `/escrows/${encodeURIComponent(id)}/open-dispute`, {
                body: dto,
            }),
            getInstructions: (id) => this.request('GET', `/escrows/${encodeURIComponent(id)}/payment-instructions`),
            getLedger: (id) => this.request('GET', `/escrows/${encodeURIComponent(id)}/ledger`),
        };
        this.admin = {
            setToken: (token) => {
                this.adminToken = token;
            },
            simulateSandboxInstruction: (paymentInstructionId, action, dto) => this.request('POST', `/admin/sandbox/psp/instructions/${encodeURIComponent(paymentInstructionId)}/${action}`, {
                admin: true,
                body: {
                    reason: dto?.reason ?? 'Simulacao controlada de confirmacao PSP em sandbox.',
                    ...(dto?.providerEventId ? { providerEventId: dto.providerEventId } : {}),
                },
            }),
            resolveDispute: (transactionId, dto, input) => this.request('POST', `/admin/escrows/${encodeURIComponent(transactionId)}/resolve-dispute`, {
                admin: true,
                headers: {
                    'Idempotency-Key': input?.idempotencyKey ?? this.buildIdempotencyKey('dispute-resolve'),
                },
                body: dto,
            }),
            resetDeliveryOtpLock: (transactionId, dto) => this.request('POST', `/admin/escrows/${encodeURIComponent(transactionId)}/reset-delivery-otp-lock`, {
                admin: true,
                body: dto,
            }),
        };
    }
    buildIdempotencyKey(prefix) {
        const random = this.tryRandomUuid() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        return `${prefix}-${random}`;
    }
    tryRandomUuid() {
        const globalCrypto = globalThis.crypto;
        if (globalCrypto?.randomUUID) {
            return globalCrypto.randomUUID();
        }
        try {
            const nodeCrypto = require('crypto');
            if (typeof nodeCrypto.randomUUID === 'function') {
                return nodeCrypto.randomUUID();
            }
        }
        catch {
        }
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
                throw new Error('Admin token não configurado. Use client.admin.setToken(token).');
            }
            headers.Authorization = `Bearer ${this.adminToken}`;
        }
        else {
            headers['x-partner-id'] = this.partnerId;
            headers['x-api-key'] = this.apiKey;
        }
        let body;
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
        const payload = isJson && payloadText ? JSON.parse(payloadText) : payloadText;
        if (!response.ok) {
            const apiError = payload;
            if (apiError?.error?.message) {
                throw new Error(apiError.error.message);
            }
            throw new Error(`HTTP ${response.status} ao chamar ${method} ${path}`);
        }
        return payload;
    }
}
exports.ArkheClient = ArkheClient;
//# sourceMappingURL=arkhe-client.js.map
