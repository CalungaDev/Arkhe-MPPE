# Domain Status Model

This archived document may contain older terminology. The current product positioning is PSP-first, non-custodial escrow orchestration.

## Overview

Arkhe Core uses three related but different axes:

1. Escrow Status
2. Fulfillment Status
3. PaymentInstruction Status

The first tracks the escrow lifecycle, the second tracks the commercial or logistical condition, and the third tracks the technical instruction sent to the financial executor.

## Current Compatibility Note

This sprint keeps the current persisted enum compatibility.

- Internal escrow state still uses `DISPUTE`.
- Public labels may present that state as `DISPUTED` or `Em disputa`.
- Current `PaymentInstructionStatus` values are `PENDING`, `PROCESSING`, `SUCCEEDED`, `FAILED` and `UNKNOWN`.
- The richer `CREATED`, `SENT`, `ACKNOWLEDGED`, `CANCELLED` and `EXPIRED` vocabulary is recommended for a future refactor, not for this sprint.

## Escrow Status Catalog

| State | Meaning | Who starts it | Preconditions | Event generated | Next possible states | Financial executor note |
| --- | --- | --- | --- | --- | --- | --- |
| `PENDING_DEPOSIT` | Escrow created and waiting for funding confirmation. | Partner / system | Escrow created. | `escrow.created` | `FUNDS_SECURED`, `DEPOSIT_FAILED`, `DEPOSIT_EXPIRED` | Executor confirms funding externally. |
| `FUNDS_SECURED` | Funding was confirmed or secured by the executor. | Executor confirmation applied by Arkhe | Funding confirmation received. | `funding.confirmed` | `DISPATCHED`, `RELEASE_PENDING`, `REFUND_PENDING`, `DISPUTE`, `MANUAL_REVIEW` | This is not a money-movement action by Arkhe. |
| `DISPATCHED` | Fulfillment has started or goods/service were dispatched. | Partner / operational workflow | Funds secured or policy allows dispatch. | `fulfillment.dispatched` | `DELIVERED`, `DISPUTE` | No financial movement implied. |
| `DELIVERED` | Fulfillment condition has been met or delivery was confirmed. | Partner / operational workflow | Dispatch completed or delivery evidence accepted. | `fulfillment.delivered` | `RELEASE_PENDING`, `REFUND_PENDING`, `DISPUTE` | Still not a payout. |
| `RELEASE_PENDING` | Arkhe emitted a release instruction and awaits executor confirmation. | Arkhe | Delivery or policy condition satisfied. | `release.instruction_created` | `COMPLETED`, `MANUAL_REVIEW`, `DISPUTE` | Release is not final until executor confirms. |
| `REFUND_PENDING` | Arkhe emitted a refund instruction and awaits executor confirmation. | Arkhe | Refund condition satisfied. | `refund.instruction_created` | `REFUNDED`, `MANUAL_REVIEW`, `DISPUTE` | Refund is not final until executor confirms. |
| `DISPUTE` | Escrow is in dispute and needs resolution. | Partner / admin workflow | Valid dispute opened. | `dispute.opened` | `RELEASE_PENDING`, `REFUND_PENDING`, `MANUAL_REVIEW` | Suspends normal release/refund eligibility. |
| `MANUAL_REVIEW` | Flow requires human review due to ambiguity, exception or inconsistency. | System / admin workflow | Operational or policy exception. | `manual_review.required` | `RELEASE_PENDING`, `REFUND_PENDING`, `CANCELLED`, `COMPLETED`, `REFUNDED` | Review is administrative, not financial. |
| `COMPLETED` | Final release was confirmed by the executor. | Executor confirmation applied by Arkhe | Release instruction succeeded. | `escrow.completed` | Terminal | Arkhe did not move the money itself. |
| `REFUNDED` | Final refund was confirmed by the executor. | Executor confirmation applied by Arkhe | Refund instruction succeeded. | `escrow.refunded` | Terminal | Arkhe did not move the money itself. |
| `CANCELLED` | Escrow closed before funding or by safe cancellation rule. | Partner / admin / system | Cancellation policy allows it. | `escrow.cancelled` | Terminal or review | No payout or refund should be implied. |
| `DEPOSIT_FAILED` | Funding failed before becoming secured. | Executor / reconciliation | Deposit instruction failed. | `funding.failed` | `MANUAL_REVIEW`, `CANCELLED` | Failure confirmation is external. |
| `DEPOSIT_EXPIRED` | Funding window expired without confirmation. | System | Funding deadline elapsed. | `funding.expired` | `CANCELLED`, `MANUAL_REVIEW` | No money movement assumed. |
| `RELEASE_FAILED` | Release instruction failed to execute. | Executor / reconciliation | Release instruction had a terminal failure. | `release.execution_failed` | `MANUAL_REVIEW`, `DISPUTE` | Not a settled payout. |
| `REFUND_FAILED` | Refund instruction failed to execute. | Executor / reconciliation | Refund instruction had a terminal failure. | `refund.execution_failed` | `MANUAL_REVIEW`, `DISPUTE` | Not a settled refund. |

## Fulfillment Status Catalog

| State | Meaning | When to use | Impacts financial status |
| --- | --- | --- | --- |
| `NOT_STARTED` | Commercial condition has not started. | Immediately after order creation or before work begins. | No. |
| `ORDER_CREATED` | The order exists and is ready for execution. | For service and B2B flows that begin with a formal order. | No. |
| `DISPATCHED` | Goods or service work has started. | Physical or operational fulfillment. | No. |
| `DELIVERED` | Fulfillment was completed or delivered. | Delivery confirmation, service completion or evidence accepted. | No. |
| `BUYER_ACCEPTED` | Buyer accepted the delivered result. | Final acceptance step when available. | No. |
| `FULFILLMENT_FAILED` | Fulfillment failed. | Delivery failed, service failed or condition broken. | No direct financial effect, but may influence refund eligibility. |
| `NOT_APPLICABLE` | No fulfillment concept is needed. | Digital or abstract workflows with no logistics leg. | No. |

## PaymentInstruction Status Catalog

| State | Meaning | Who confirms | Next system action |
| --- | --- | --- | --- |
| `PENDING` | Instruction exists but has not been executed yet. | Arkhe or dispatch worker after creation. | Dispatch to executor. |
| `PROCESSING` | Instruction is being processed by the executor or provider path. | Executor or provider callback. | Wait for webhook or reconciliation. |
| `SUCCEEDED` | Execution was confirmed. | Executor. | Advance escrow to the final state that matches the instruction type. |
| `FAILED` | Execution failed. | Executor. | Send escrow to failure, review or dispute path as applicable. |
| `UNKNOWN` | Final result is not yet known. | No confirmation yet. | Retry, query status or reconcile. |

## Event Map

### Existing events

- `escrow.created`
- `escrow.status.changed`
- `payment.deposit.requested`
- `payment_instruction.dispatch`
- `payment.deposit.confirmed`
- `payment.release.succeeded`
- `payment.refund.succeeded`
- Audit actions such as `ESCROW_CREATED`, `STATUS_CHANGED`, `WEBHOOK_RECEIVED`, `WEBHOOK_SENT`, `PARTNER_AUTHENTICATED` and `PARTNER_AUTH_FAILED`

### Recommended public-domain events

- `funding.confirmed`
- `fulfillment.dispatched`
- `fulfillment.delivered`
- `release.instruction_created`
- `release.execution_confirmed`
- `refund.instruction_created`
- `refund.execution_confirmed`
- `dispute.opened`
- `dispute.resolved`
- `escrow.completed`
- `escrow.refunded`
- `escrow.cancelled`
- `manual_review.required`

### Gaps and risk

- Public docs currently rely on internal enum values for compatibility.
- A future event-versioning layer would make the public event vocabulary safer to evolve.
- `DISPUTE` should remain backward compatible until a migration plan exists.

## Rules of Interpretation

- `DISPATCHED` and `DELIVERED` are fulfillment states, not settlement states.
- `RELEASE_PENDING` and `REFUND_PENDING` are instruction states, not money-moved states.
- `COMPLETED` and `REFUNDED` require external confirmation from the financial executor.
- Fulfillment success does not mean financial success.
- Dispute interrupts normal release/refund eligibility.
