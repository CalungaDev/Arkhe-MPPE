import { ApiProperty } from '@nestjs/swagger';

export class LedgerEntryResponseDto {
  @ApiProperty({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  id!: string;

  @ApiProperty({ example: 'DEBIT', enum: ['DEBIT', 'CREDIT'] })
  direction!: 'DEBIT' | 'CREDIT';

  @ApiProperty({ example: 'ESCROW_CONTROL', enum: ['BUYER', 'SELLER', 'ESCROW_CONTROL', 'FEE_ARKHE'] })
  accountType!: 'BUYER' | 'SELLER' | 'ESCROW_CONTROL' | 'FEE_ARKHE';

  @ApiProperty({ example: '1000', description: 'Valor em minor units como string (BigInt).' })
  amountMinor!: string;

  @ApiProperty({ example: 'AOA' })
  currency!: string;

  @ApiProperty({ example: 'escrow:FUNDS_SECURED' })
  reference!: string;

  @ApiProperty({ example: '2026-04-29T12:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: 'a1b2c3d4e5f6...64chars', description: 'Hash SHA-256 encadeado da entrada do ledger.' })
  ledgerHash!: string | null;
}
