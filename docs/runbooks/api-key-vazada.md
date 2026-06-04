# API Key Leaked

## Symptoms

- Unusual auth failures.
- Unusual partner activity from new IPs.

## Impact

- Partner access may be compromised.

## Check

- `partner_auth_failures_total`
- recent partner audit logs
- allowlist entries

## Immediate actions

1. Revoke the leaked key.
2. Rotate the partner webhook secret if needed.
3. Add the suspicious IP to incident notes.

## Fix

- Create a fresh API key.
- Review all recent actions for abuse.

## Validate

- Old key no longer works.
- New key works only from allowed IPs.
