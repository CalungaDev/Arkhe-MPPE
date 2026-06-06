# Idempotency and Retries

## When to use idempotency
Use `Idempotency-Key` for every write action that can create or transition money-related state.

## Idempotent endpoints
- `POST /api/v1/escrows`
- `POST /api/v1/escrows/:id/request-release`
- `POST /api/v1/escrows/:id/request-refund`
- `POST /api/v1/escrows/:id/mark-delivered`
- `POST /api/v1/escrows/:id/open-dispute`
- `POST /api/v1/admin/reconciliation/run`

## Recommended headers
```http
Idempotency-Key: 9d67f9ef-a86b-442b-8a65-9ad69c0d9477
x-request-id: req-123
```

## Retry rules
- Retry only after checking state when the response is unknown.
- Never assume financial success from HTTP 2xx alone.
- Treat PSP webhook duplicates as safe retries.
- If a timeout occurs, query `GET /api/v1/escrows/:id` or `GET /api/v1/escrows/:id/payment-instructions` before retrying.

## Core rule
The client must never assume financial success just because the HTTP call succeeded technically.
Financial success comes from a confirmed PSP event and/or reconciliation.

