export type EscrowStatus = 'PENDING_DEPOSIT' | 'FUNDS_SECURED' | 'DEPOSIT_FAILED' | 'DEPOSIT_EXPIRED' | 'DISPATCHED' | 'DELIVERED' | 'RELEASE_PENDING' | 'RELEASE_FAILED' | 'COMPLETED' | 'DISPUTE' | 'REFUND_PENDING' | 'REFUND_FAILED' | 'REFUNDED' | 'CANCELLED' | 'MANUAL_REVIEW';
export type EscrowStrategy = 'STANDARD' | 'DIGITAL_P2P' | 'PHYSICAL_OTP' | 'SERVICES_MILESTONE';
export type PaymentInstructionType = 'DEPOSIT' | 'RELEASE' | 'REFUND';
export type PaymentInstructionStatus = 'PENDING' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN';
export type DisputeCategory = 'ITEM_DAMAGED' | 'ITEM_NOT_RECEIVED' | 'PAYMENT_NOT_RELEASED' | 'OTHER';
export type CreateEscrowDto = {
    externalReference?: string;
    amountMinor: string;
    currency: string;
    buyerReference: string;
    sellerReference: string;
    description?: string;
    expiresAt?: string;
    metadata?: Record<string, unknown>;
    providerCode?: string;
    escrowStrategy?: EscrowStrategy;
};
export type MarkDispatchedDto = {
    reason?: string;
};
export type MarkDeliveredDto = {
    reason?: string;
    deliveryOtp?: string;
};
export type RequestReleaseInput = {
    idempotencyKey?: string;
    provider?: string;
};
export type RequestRefundInput = {
    idempotencyKey?: string;
    provider?: string;
};
export type OpenDisputeDto = {
    category: DisputeCategory;
    reason?: string;
    evidenceUrls?: string[];
};
export type ResolveDisputeDto = {
    partnerId: string;
    resolution: 'RELEASE' | 'REFUND';
    providerCode?: string;
    reason?: string;
    decisionSummary: string;
    decisionEvidenceUrls?: string[];
};
export type ResetDeliveryOtpLockDto = {
    partnerId: string;
    reason?: string;
};
export type SandboxInstructionAction = 'succeed' | 'fail' | 'unknown' | 'processing';
export type SandboxInstructionActionDto = {
    reason?: string;
    providerEventId?: string;
};
export type EscrowResponseDto = {
    id: string;
    externalReference?: string | null;
    amountMinor: string;
    currency: string;
    status: EscrowStatus;
    version: number;
    buyerReference: string;
    sellerReference: string;
    escrowStrategy: EscrowStrategy;
    createdAt: string;
    updatedAt: string;
};
export type PaymentInstructionResponseDto = {
    id: string;
    transactionId: string;
    type: PaymentInstructionType;
    amountMinor: string;
    currency: string;
    status: PaymentInstructionStatus;
    providerCode: string;
    providerReference?: string | null;
    idempotencyKey: string;
    createdAt: string;
    updatedAt: string;
    failureCode?: string | null;
    failureMessage?: string | null;
};
export type LedgerEntryResponseDto = {
    id: string;
    direction: 'DEBIT' | 'CREDIT';
    accountType: 'BUYER' | 'SELLER' | 'ESCROW_CONTROL' | 'FEE_ARKHE';
    amountMinor: string;
    currency: string;
    reference: string;
    createdAt: string;
};
export type ArkheApiError = {
    error: {
        code: string;
        message: string;
        requestId?: string;
        details?: unknown;
    };
};
