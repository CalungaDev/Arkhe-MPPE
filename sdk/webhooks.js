"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeArkheWebhookSignature = computeArkheWebhookSignature;
exports.verifyArkheWebhookSignature = verifyArkheWebhookSignature;
function sortJson(value) {
    if (value === null || value === undefined)
        return value;
    if (Array.isArray(value))
        return value.map(sortJson);
    if (typeof value !== 'object')
        return value;
    const record = value;
    const keys = Object.keys(record).sort((a, b) => a.localeCompare(b));
    const result = {};
    for (const key of keys) {
        result[key] = sortJson(record[key]);
    }
    return result;
}
function canonicalJson(value) {
    return JSON.stringify(sortJson(value));
}
function hmacSha256Hex(secret, payload) {
    try {
        const crypto = require('crypto');
        return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
    }
    catch {
        throw new Error('Ambiente sem crypto Node.js. Valide a assinatura no servidor (Node) ou implemente HMAC-SHA256 no seu runtime.');
    }
}
function computeArkheWebhookSignature(input) {
    const canonical = canonicalJson(input.payload);
    const signatureHex = hmacSha256Hex(input.secret, canonical);
    return `v1=${signatureHex}`;
}
function verifyArkheWebhookSignature(input) {
    const signature = (input.signatureHeader ?? input.event.signature ?? '').trim();
    if (!/^v1=[0-9a-fA-F]+$/.test(signature)) {
        return false;
    }
    const { signature: _ignored, ...unsigned } = input.event;
    const expected = computeArkheWebhookSignature({
        secret: input.secret,
        payload: unsigned,
    });
    return expected.toLowerCase() === signature.toLowerCase();
}
//# sourceMappingURL=webhooks.js.map