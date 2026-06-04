# Partner Compromised

## Symptoms

- Requests from unknown IPs.
- Suspicious release/refund attempts.
- Repeated auth failures.

## Impact

- Partner traffic must be treated as untrusted.

## Check

- partner audit trail
- auth failure logs
- IP allowlist history

## Immediate actions

1. Suspend the partner if required.
2. Revoke active API keys.
3. Rotate webhook secret.

## Fix

- Issue new credentials only after review.
- Tighten the allowlist.

## Validate

- Suspicious requests are blocked.
- Legitimate access resumes only with new credentials.
