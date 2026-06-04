import type { CreateEscrowDto, EscrowResponseDto, LedgerEntryResponseDto, MarkDeliveredDto, MarkDispatchedDto, OpenDisputeDto, PaymentInstructionResponseDto, RequestRefundInput, RequestReleaseInput, ResetDeliveryOtpLockDto, ResolveDisputeDto, SandboxInstructionAction, SandboxInstructionActionDto } from './types';
type ArkheClientOptions = {
    baseUrl: string;
    partnerId: string;
    apiKey: string;
    adminToken?: string;
    fetchImpl?: typeof fetch;
};
export declare class ArkheClient {
    private readonly baseUrl;
    private readonly partnerId;
    private readonly apiKey;
    private adminToken?;
    private readonly fetchImpl;
    readonly escrows: {
        create: (dto: CreateEscrowDto, input?: {
            idempotencyKey?: string;
        }) => Promise<EscrowResponseDto>;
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
        simulateSandboxInstruction: (paymentInstructionId: string, action: SandboxInstructionAction, dto?: SandboxInstructionActionDto) => Promise<unknown>;
        resolveDispute: (transactionId: string, dto: ResolveDisputeDto, input?: {
            idempotencyKey?: string;
        }) => Promise<PaymentInstructionResponseDto>;
        resetDeliveryOtpLock: (transactionId: string, dto: ResetDeliveryOtpLockDto) => Promise<unknown>;
    };
    constructor(options: ArkheClientOptions);
    private buildIdempotencyKey;
    private tryRandomUuid;
    private request;
}
export {};
