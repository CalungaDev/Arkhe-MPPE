# PSP Pilot Event / State / Action Matrix

| Event | When it fires | Minimum payload | PSP action | UX impact |
| --- | --- | --- | --- | --- |
| `payment.deposit.requested` | Arkhe creates the initial deposit instruction | `paymentInstructionId`, `escrowId`, `amountMinor`, `currency`, `providerCode` | Execute deposit on PSP rails | Shows the buyer that payment is pending |
| `payment_instruction.dispatch` | Arkhe dispatches a payment instruction to the executor | `paymentInstructionId` | Start the PSP execution workflow | Keeps the PSP backend in sync with the instruction lifecycle |
| `escrow.status.changed` | Any escrow state transition stored by Arkhe | `transactionId`, `fromStatus`, `toStatus`, `amountMinor`, `currency` | Refresh the case view and reconcile state | Explains why the escrow moved between states |

Future / not confirmed in code:
- `payment.confirmed`
- `payment.failed`
- `delivery.marked`
- `release.requested`
- `release.completed`
- `refund.requested`
- `refund.completed`
- `dispute.opened`
- `escrow.closed`
- `reconciliation.mismatch`
