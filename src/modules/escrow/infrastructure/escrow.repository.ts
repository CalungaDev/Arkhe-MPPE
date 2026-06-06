import { Injectable } from '@nestjs/common';
import { EscrowTransaction, LedgerEntry, PaymentInstruction, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class EscrowRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByIdempotencyKey(partnerId: string, idempotencyKey: string): Promise<EscrowTransaction | null> {
    return this.prisma.escrowTransaction.findUnique({
      where: {
        partner_idempotency_unique: {
          partnerId,
          idempotencyKey,
        },
      },
    });
  }

  findByIdForPartner(partnerId: string, id: string): Promise<EscrowTransaction | null> {
    return this.prisma.escrowTransaction.findFirst({
      where: { partnerId, id },
    });
  }

  listPaymentInstructionsForPartner(partnerId: string, transactionId: string): Promise<PaymentInstruction[]> {
    return this.prisma.paymentInstruction.findMany({
      where: {
        partnerId,
        transactionId,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  findPaymentInstructionForPartner(partnerId: string, transactionId: string, instructionId: string): Promise<PaymentInstruction | null> {
    return this.prisma.paymentInstruction.findFirst({
      where: {
        partnerId,
        transactionId,
        id: instructionId,
      },
    });
  }

  listLedgerEntriesForPartner(partnerId: string, transactionId: string): Promise<LedgerEntry[]> {
    return this.prisma.ledgerEntry.findMany({
      where: {
        partnerId,
        transactionId,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  create(data: Prisma.EscrowTransactionCreateInput): Promise<EscrowTransaction> {
    return this.prisma.escrowTransaction.create({ data });
  }
}
