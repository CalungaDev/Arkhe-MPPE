import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuditActorType,
  EscrowStatus,
  PartnerStatus,
  PaymentInstruction,
  PaymentInstructionStatus,
  PaymentInstructionType,
  Prisma,
  ReconciliationRunStatus,
  ReconciliationMismatchType,
  ReconciliationSeverity,
} from '@prisma/client';
import { DomainError } from '../../../common/errors/domain-error';
import { CurrentPartner } from '../../../common/types/current-partner.type';
import { PrismaService } from '../../../prisma/prisma.service';
import { mapInstructionToEscrowStatus } from '../../escrow/domain/state-machine/payment-instruction-to-escrow-status';
import { EscrowService } from '../../escrow/application/escrow.service';
import { PaymentOrchestratorService } from '../../payments/application/payment-orchestrator.service';
import { ReconciliationRepository } from '../infrastructure/reconciliation.repository';
import { PaymentInstructionRepository } from '../../payment-instruction/infrastructure/payment-instruction.repository';
import { hostname } from 'os';
import { readReconciliationServiceConfig } from './reconciliation-operational.config';

type RunTotals = {
  totalArkheRecords: number;
  totalProviderRecords: number;
  totalMatchedRecords: number;
  totalMismatches: number;
};

@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly reconciliationRepository: ReconciliationRepository,
    private readonly paymentOrchestrator: PaymentOrchestratorService,
    private readonly escrowService: EscrowService,
    private readonly configService: ConfigService,
    private readonly paymentInstructionRepository: PaymentInstructionRepository,
  ) {}

  async runManual(input: {
    partnerId: string;
    providerCode?: string;
    businessDate?: Date;
  }) {
    const partner = await this.prisma.partner.findUnique({
      where: { id: input.partnerId },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        defaultProviderCode: true,
      },
    });

    if (!partner) {
      throw new DomainError('PARTNER_NOT_FOUND', 'Parceiro nao encontrado para reconciliacao.');
    }

    if (partner.status !== PartnerStatus.ACTIVE) {
      throw new DomainError('PARTNER_NOT_ACTIVE', 'Parceiro sem permissao ativa para reconciliacao.');
    }

    const providerCode = input.providerCode?.trim().toUpperCase() ?? partner.defaultProviderCode?.trim().toUpperCase();
    if (!providerCode) {
      throw new DomainError(
        'PARTNER_PROVIDER_REQUIRED',
        'Nenhum provedor de pagamento ativo configurado para reconciliacao deste parceiro.',
      );
    }

    const businessDate = input.businessDate ?? new Date();
    const run = await this.reconciliationRepository.createRun({
      partnerId: partner.id,
      providerCode,
      businessDate,
      status: 'RUNNING',
    });

    const totals: RunTotals = {
      totalArkheRecords: 0,
      totalProviderRecords: 0,
      totalMatchedRecords: 0,
      totalMismatches: 0,
    };

    try {
      const [dayStart, dayEnd] = this.getDayRange(businessDate);
      const instructions = await this.prisma.paymentInstruction.findMany({
        where: {
          partnerId: partner.id,
          providerCode,
          createdAt: {
            gte: dayStart,
            lte: dayEnd,
          },
        },
        include: {
          transaction: true,
        },
        orderBy: [{ createdAt: 'asc' }],
      });

      for (const instruction of instructions) {
        totals.totalArkheRecords += 1;

        try {
          const providerStatus = await this.paymentOrchestrator.getTransactionStatus({
            partnerId: instruction.partnerId,
            providerCode: instruction.providerCode,
            transactionId: instruction.transactionId,
            instructionType: instruction.type,
            paymentInstructionId: instruction.id,
            providerReference: instruction.providerReference ?? undefined,
            idempotencyKey: instruction.idempotencyKey,
          });

          totals.totalProviderRecords += 1;

          await this.reconcileInstruction({
            runId: run.id,
            partner: {
              id: partner.id,
              code: partner.code,
              name: partner.name,
              status: partner.status,
              apiKeyScopes: [],
            },
            instruction,
            providerCode,
            providerStatus,
            totals,
          });
        } catch (error) {
          await this.createMismatch({
            runId: run.id,
            instruction,
            mismatchType: ReconciliationMismatchType.UNKNOWN_PAYMENT_INSTRUCTION,
            severity: ReconciliationSeverity.HIGH,
            providerStatus: 'UNKNOWN',
            details: {
              reason: 'Falha ao consultar status no provedor durante reconciliacao.',
              error: this.resolveErrorMessage(error),
            },
          });
          totals.totalMismatches += 1;
        }
      }

      await this.reconciliationRepository.completeRun({
        runId: run.id,
        totals,
      });
    } catch (error) {
      await this.reconciliationRepository.failRun({
        runId: run.id,
        reason: this.resolveErrorMessage(error),
      });

      throw error;
    }

    return this.reconciliationRepository.findRunById(run.id);
  }

  async reconcileUnknownInstructionsBatch(): Promise<{ runs: number; scannedInstructions: number }> {
    const config = readReconciliationServiceConfig(this.configService);
    const unknownMaxAgeSeconds = config.unknownMinAgeSeconds;
    const take = config.unknownBatchSize;
    const leaseSeconds = config.unknownLeaseSeconds ?? 300;
    const configuredId = this.configService.get<string>('RECONCILIATION_WORKER_ID')?.trim();
    const workerId = configuredId || `recon-${hostname()}:${process.pid}`;

    // Claim UNKNOWN instructions with FOR UPDATE SKIP LOCKED + distributed lease
    const unknownInstructions = await this.paymentInstructionRepository.claimReconciliationBatch({
      workerId,
      limit: take,
      leaseSeconds,
      statuses: ['UNKNOWN' as PaymentInstructionStatus],
      olderThanUpdatedAt: new Date(Date.now() - unknownMaxAgeSeconds * 1000),
    });

    const groups = new Map<string, { partnerId: string; providerCode: string; businessDate: Date }>();

    for (const instruction of unknownInstructions) {
      const businessDate = new Date(instruction.createdAt);
      const key = `${instruction.partnerId}:${instruction.providerCode}:${businessDate.toISOString().slice(0, 10)}`;

      if (!groups.has(key)) {
        groups.set(key, {
          partnerId: instruction.partnerId,
          providerCode: instruction.providerCode,
          businessDate,
        });
      }
    }

    for (const group of groups.values()) {
      await this.runManual(group);
    }

    // Release all claimed locks after processing
    for (const instruction of unknownInstructions) {
      await this.paymentInstructionRepository.releaseLock(instruction.id, workerId);
    }

    return {
      runs: groups.size,
      scannedInstructions: unknownInstructions.length,
    };
  }

  listRuns(input: {
    partnerId?: string;
    providerCode?: string;
    status?: 'RUNNING' | 'COMPLETED' | 'FAILED';
    take?: number;
  }) {
    return this.reconciliationRepository.listRuns({
      partnerId: input.partnerId,
      providerCode: input.providerCode?.trim().toUpperCase(),
      status: input.status as ReconciliationRunStatus | undefined,
      take: Math.min(input.take ?? 50, 500),
    });
  }

  async getRun(runId: string) {
    const run = await this.reconciliationRepository.findRunById(runId);
    if (!run) {
      throw new DomainError('RECONCILIATION_RUN_NOT_FOUND', 'Execucao de reconciliacao nao encontrada.');
    }

    return run;
  }

  listItems(input: {
    severity?: ReconciliationSeverity;
    mismatchType?: ReconciliationMismatchType;
    status?: 'OPEN' | 'RESOLVED';
    take?: number;
  }) {
    return this.reconciliationRepository.listItems({
      severity: input.severity,
      mismatchType: input.mismatchType,
      status: input.status,
      take: Math.min(input.take ?? 100, 500),
    });
  }

  resolveItem(itemId: string, note: string) {
    return this.reconciliationRepository.resolveItem({ itemId, note });
  }

  private async reconcileInstruction(input: {
    runId: string;
    partner: CurrentPartner;
    instruction: PaymentInstruction & { transaction: { status: EscrowStatus } };
    providerCode: string;
    providerStatus: {
      status: 'SUCCEEDED' | 'FAILED' | 'PROCESSING' | 'NOT_FOUND' | 'UNKNOWN';
      providerReference?: string;
      amountMinor?: bigint;
      currency?: string;
      reason?: string;
      raw?: Record<string, unknown>;
    };
    totals: RunTotals;
  }): Promise<void> {
    const { instruction, providerStatus } = input;

    if (instruction.status === PaymentInstructionStatus.UNKNOWN) {
      if (providerStatus.status === 'SUCCEEDED') {
        await this.escrowService.applyPaymentInstructionResult({
          partner: input.partner,
          transactionId: instruction.transactionId,
          paymentInstructionId: instruction.id,
          instructionType: instruction.type,
          providerStatus: PaymentInstructionStatus.SUCCEEDED,
          providerCode: input.providerCode,
          amountMinor: providerStatus.amountMinor,
          currency: providerStatus.currency,
          providerReference: providerStatus.providerReference,
          reason: 'Reconciliacao confirmou sucesso da instrucao UNKNOWN.',
          context: {},
          actorType: AuditActorType.SYSTEM,
          actorId: 'payment-reconciliation',
          source: 'PAYMENT_RECONCILIATION',
        });
      } else if (providerStatus.status === 'FAILED') {
        await this.escrowService.applyPaymentInstructionResult({
          partner: input.partner,
          transactionId: instruction.transactionId,
          paymentInstructionId: instruction.id,
          instructionType: instruction.type,
          providerStatus: PaymentInstructionStatus.FAILED,
          providerCode: input.providerCode,
          amountMinor: providerStatus.amountMinor,
          currency: providerStatus.currency,
          providerReference: providerStatus.providerReference,
          reason: providerStatus.reason ?? 'Reconciliacao confirmou falha da instrucao UNKNOWN.',
          context: {},
          actorType: AuditActorType.SYSTEM,
          actorId: 'payment-reconciliation',
          source: 'PAYMENT_RECONCILIATION',
        });
      } else {
        await this.createMismatch({
          runId: input.runId,
          instruction,
          mismatchType: ReconciliationMismatchType.UNKNOWN_PAYMENT_INSTRUCTION,
          severity: providerStatus.status === 'NOT_FOUND' ? ReconciliationSeverity.HIGH : ReconciliationSeverity.MEDIUM,
          providerStatus: providerStatus.status,
          details: {
            providerReason: providerStatus.reason ?? null,
            raw: providerStatus.raw ?? null,
          },
        });
        input.totals.totalMismatches += 1;

        this.logger.error(
          `ALERTA_RECONCILIACAO_UNKNOWN: paymentInstructionId=${instruction.id} partnerId=${instruction.partnerId} providerCode=${instruction.providerCode}`,
        );
        return;
      }
    }

    if (providerStatus.status === 'SUCCEEDED') {
      const amountMatches =
        providerStatus.amountMinor === undefined || providerStatus.amountMinor === instruction.amountMinor;
      const currencyMatches =
        providerStatus.currency === undefined || providerStatus.currency.toUpperCase() === instruction.currency;

      if (!amountMatches) {
        await this.createMismatch({
          runId: input.runId,
          instruction,
          mismatchType: ReconciliationMismatchType.AMOUNT_MISMATCH,
          severity: ReconciliationSeverity.HIGH,
          providerStatus: providerStatus.status,
          providerAmountMinor: providerStatus.amountMinor,
          details: {
            reason: 'Valor reportado pelo provedor difere da Arkhe.',
          },
        });
        input.totals.totalMismatches += 1;
      }

      if (!currencyMatches) {
        await this.createMismatch({
          runId: input.runId,
          instruction,
          mismatchType: ReconciliationMismatchType.CURRENCY_MISMATCH,
          severity: ReconciliationSeverity.CRITICAL,
          providerStatus: providerStatus.status,
          details: {
            reason: 'Moeda reportada pelo provedor difere da Arkhe.',
            providerCurrency: providerStatus.currency,
          },
        });
        input.totals.totalMismatches += 1;
      }

      await this.validateEscrowStatusConsistency(input.runId, instruction);
      await this.validateLedgerBalance(input.runId, instruction);

      if (amountMatches && currencyMatches) {
        input.totals.totalMatchedRecords += 1;
      }

      return;
    }

    if (instruction.status === PaymentInstructionStatus.SUCCEEDED && providerStatus.status === 'FAILED') {
      await this.createMismatch({
        runId: input.runId,
        instruction,
        mismatchType: ReconciliationMismatchType.STATUS_MISMATCH,
        severity: ReconciliationSeverity.CRITICAL,
        providerStatus: providerStatus.status,
        details: {
          reason: 'Arkhe marcou SUCCEEDED mas provedor reporta FAILED.',
          providerReason: providerStatus.reason ?? null,
        },
      });
      input.totals.totalMismatches += 1;
      return;
    }

    if (providerStatus.status === 'NOT_FOUND') {
      await this.createMismatch({
        runId: input.runId,
        instruction,
        mismatchType: ReconciliationMismatchType.MISSING_IN_PROVIDER,
        severity: ReconciliationSeverity.HIGH,
        providerStatus: providerStatus.status,
      });
      input.totals.totalMismatches += 1;
      return;
    }

    if (providerStatus.status === 'PROCESSING' || providerStatus.status === 'UNKNOWN') {
      await this.createMismatch({
        runId: input.runId,
        instruction,
        mismatchType: ReconciliationMismatchType.STATUS_MISMATCH,
        severity: ReconciliationSeverity.MEDIUM,
        providerStatus: providerStatus.status,
        details: {
          reason: 'Estado do provedor ainda nao conclusivo.',
        },
      });
      input.totals.totalMismatches += 1;
    }
  }

  private async validateEscrowStatusConsistency(
    runId: string,
    instruction: PaymentInstruction & { transaction: { status: EscrowStatus } },
  ): Promise<void> {
    const currentEscrowStatus = instruction.transaction.status;

    if (instruction.type === PaymentInstructionType.DEPOSIT) {
      const acceptedStates: EscrowStatus[] = [
        EscrowStatus.FUNDS_SECURED,
        EscrowStatus.DISPATCHED,
        EscrowStatus.DELIVERED,
        EscrowStatus.RELEASE_PENDING,
        EscrowStatus.COMPLETED,
        EscrowStatus.DISPUTE,
        EscrowStatus.REFUND_PENDING,
        EscrowStatus.REFUNDED,
      ];

      if (acceptedStates.includes(currentEscrowStatus)) {
        return;
      }
    } else {
      const expected = mapInstructionToEscrowStatus(instruction.type);
      if (currentEscrowStatus === expected) {
        return;
      }
    }

    await this.createMismatch({
      runId,
      instruction,
      mismatchType: ReconciliationMismatchType.ESCROW_STATE_INCONSISTENT,
      severity: ReconciliationSeverity.CRITICAL,
      providerStatus: 'SUCCEEDED',
      details: {
        escrowStatus: currentEscrowStatus,
      },
    });
  }

  private async validateLedgerBalance(
    runId: string,
    instruction: PaymentInstruction,
  ): Promise<void> {
    const entries = await this.reconciliationRepository.listLedgerEntriesByTransaction({
      partnerId: instruction.partnerId,
      transactionId: instruction.transactionId,
    });

    if (!entries.length) {
      await this.createMismatch({
        runId,
        instruction,
        mismatchType: ReconciliationMismatchType.LEDGER_OUT_OF_BALANCE,
        severity: ReconciliationSeverity.CRITICAL,
        providerStatus: 'UNKNOWN',
        details: {
          reason: 'Nenhum lancamento no ledger para a transacao reconciliada.',
        },
      });
      return;
    }

    let signedTotal = 0n;
    for (const entry of entries) {
      if (entry.direction === 'DEBIT') {
        signedTotal += entry.amountMinor;
      } else {
        signedTotal -= entry.amountMinor;
      }
    }

    if (signedTotal !== 0n) {
      await this.createMismatch({
        runId,
        instruction,
        mismatchType: ReconciliationMismatchType.LEDGER_OUT_OF_BALANCE,
        severity: ReconciliationSeverity.CRITICAL,
        providerStatus: 'UNKNOWN',
        details: {
          signedTotal: signedTotal.toString(),
        },
      });
    }
  }

  private async createMismatch(input: {
    runId: string;
    instruction: PaymentInstruction;
    mismatchType: ReconciliationMismatchType;
    severity: ReconciliationSeverity;
    providerStatus: string;
    providerAmountMinor?: bigint;
    details?: Record<string, unknown>;
  }): Promise<void> {
    await this.reconciliationRepository.createItem({
      runId: input.runId,
      partnerId: input.instruction.partnerId,
      transactionId: input.instruction.transactionId,
      paymentInstructionId: input.instruction.id,
      providerCode: input.instruction.providerCode,
      providerReference: input.instruction.providerReference ?? null,
      mismatchType: input.mismatchType,
      severity: input.severity,
      arkheAmountMinor: input.instruction.amountMinor,
      providerAmountMinor: input.providerAmountMinor,
      currency: input.instruction.currency,
      arkheStatus: input.instruction.status,
      providerStatus: input.providerStatus,
      details: input.details as Prisma.InputJsonValue | undefined,
    });
  }

  private getDayRange(date: Date): [Date, Date] {
    const start = new Date(date);
    start.setUTCHours(0, 0, 0, 0);

    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    end.setUTCMilliseconds(-1);

    return [start, end];
  }

  private resolveErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) {
      return error.message.slice(0, 512);
    }

    return 'Falha inesperada na reconciliacao.';
  }
}
