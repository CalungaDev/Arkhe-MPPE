import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { LedgerService } from './ledger.service';

export type ChainVerificationResult = {
  transactionId: string;
  isValid: boolean;
  totalEntries: number;
  errorCode?: string;
  errorMessage?: string;
};

export type BulkVerificationSummary = {
  scanned: number;
  valid: number;
  corrupted: number;
  errors: number;
  results: ChainVerificationResult[];
};

@Injectable()
export class LedgerVerificationService {
  private readonly logger = new Logger(LedgerVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LedgerService,
  ) {}

  /**
   * Verifies the hash chain for a single transaction.
   */
  async verifyTransaction(transactionId: string): Promise<ChainVerificationResult> {
    try {
      const result = await this.prisma.$transaction(
        (tx) => this.ledgerService.validateLedgerChainIntegrity(tx, transactionId),
      );

      return {
        transactionId,
        isValid: result.isValid,
        totalEntries: result.totalEntries,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro desconhecido';
      const code = (error as any)?.code ?? 'LEDGER_VERIFICATION_INTERNAL_ERROR';

      this.logger.error(
        `Falha na verificacao da hash chain do ledger. transactionId=${transactionId} code=${code} message=${message}`,
      );

      return {
        transactionId,
        isValid: false,
        totalEntries: 0,
        errorCode: code,
        errorMessage: message,
      };
    }
  }

  /**
   * Scans recent transactions with ledger entries and verifies each chain.
   * 
   * @param limit - Maximum number of transactions to scan
   * @returns Summary with per-transaction results
   */
  async verifyRecentTransactions(limit = 100): Promise<BulkVerificationSummary> {
    // Find distinct transaction IDs that have ledger entries, ordered by most recent first
    const recentTransactions = await this.prisma.ledgerEntry.findMany({
      select: { transactionId: true },
      distinct: ['transactionId'],
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const results: ChainVerificationResult[] = [];
    let valid = 0;
    let corrupted = 0;
    let errors = 0;

    for (const { transactionId } of recentTransactions) {
      const result = await this.verifyTransaction(transactionId);
      results.push(result);

      if (result.isValid) {
        valid++;
      } else if (result.errorCode === 'LEDGER_CHAIN_INTEGRITY_FAILED') {
        corrupted++;
      } else {
        errors++;
      }
    }

    if (corrupted > 0) {
      this.logger.error(
        `ALERTA_CRITICO: ${corrupted} transacoes com hash chain corrompida detectadas na verificacao periodica.`,
      );
    }

    return {
      scanned: recentTransactions.length,
      valid,
      corrupted,
      errors,
      results,
    };
  }
}
