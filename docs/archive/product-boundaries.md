# Product Boundaries

## Arkhe Core

Arkhe Core is the non-custodial escrow engine. It:

- creates escrow contracts;
- applies the escrow state machine;
- emits `PaymentInstruction` records for external execution;
- handles disputes, audit, idempotency, reconciliation, webhooks and workers;
- enforces partner isolation in a multi-tenant model.

Arkhe Core does not receive, retain, custody, settle or move third-party funds directly.

## Arkhe vs Executor Financeiro

| Responsibility | Arkhe Core | PSP/Banco/Instituicao autorizada |
| --- | --- | --- |
| Receive funds | No | Yes |
| Hold funds | No | Yes, when applicable |
| Move funds | No | Yes |
| Confirm funding | Records confirmation | Executes/confirms |
| Emit technical instruction | Yes | Receives/processes |
| Execute payout | No | Yes |
| Execute refund | No | Yes |
| Control states | Yes | Not necessarily |
| Escrow rules | Yes | Optional |
| Technical ledger | Yes | Optional |
| Audit | Yes | Yes |
| Reconciliation | Yes | Yes |

## Who uses Arkhe Core

- Licensed PSPs.
- Banks.
- Marketplaces.
- Fintechs.
- B2B platforms.
- Regulated wallet providers.
- Institutions with regulated financial infrastructure.

The PSP is the first strategic validation case, but it is not the only audience Arkhe Core can serve.

## Who is the end user

Buyers, sellers, merchants, service providers and final customers normally do not integrate the core directly. They experience the protected flow through a marketplace, PSP app, bank app, checkout, co-branded experience, protected payment link or PWA owned by a partner.

## Arkhe Link

Arkhe Link is a product-bounding label for a separate P2P, social-commerce and escrow-link experience.

It is not implemented as a separate module in this repository.

- Owns the buyer and seller experience.
- Consumes the core through API or SDK.
- Must remain separable from the core domain.

## Arkhe Business API

Arkhe Business API is a product-bounding label for a B2B gateway layer for marketplaces, service platforms and partner applications.

It is not implemented as a separate module in this repository.

- Exposes partner-facing APIs.
- Can start close to the core, but should remain separable.
- Consumes the core rather than duplicating escrow logic.

## Executor financeiro

The authorized executor is the regulated institution that receives, holds and moves funds when the model requires it.

- PSPs execute financial movement for the first validation path.
- Banks can use Arkhe Core on top of their existing financial infrastructure.
- Wallets and regulated infrastructure can also act as the execution layer when applicable.
