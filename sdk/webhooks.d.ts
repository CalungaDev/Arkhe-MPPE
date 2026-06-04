export type ArkheWebhookEvent = {
    eventId: string;
    type: string;
    escrowId: string | null;
    status: string | null;
    timestamp: string;
    signature: string;
    data?: unknown;
};
export declare function computeArkheWebhookSignature(input: {
    secret: string;
    payload: Omit<ArkheWebhookEvent, 'signature'>;
}): string;
export declare function verifyArkheWebhookSignature(input: {
    secret: string;
    event: ArkheWebhookEvent;
    signatureHeader?: string;
}): boolean;
