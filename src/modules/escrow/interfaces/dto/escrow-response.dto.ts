import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EscrowStatus } from '@prisma/client';
import { EscrowStrategy } from '../../domain/escrow-strategy';

export class EscrowResponseDto {
  @ApiProperty({ example: '0f8fad5b-d9cb-469f-a165-70867728950e' })
  id!: string;

  @ApiPropertyOptional({ example: 'ORDER-92831' })
  externalReference?: string | null;

  @ApiProperty({ example: '25000000' })
  amountMinor!: string;

  @ApiProperty({ example: 'AOA' })
  currency!: string;

  @ApiProperty({
    enum: EscrowStatus,
    example: EscrowStatus.PENDING_DEPOSIT,
    description:
      'Internal escrow lifecycle status. Fulfillment and payment instruction states are distinct concepts; public UI may display DISPUTE as DISPUTED / Em disputa.',
  })
  status!: EscrowStatus;

  @ApiProperty({ example: 1 })
  version!: number;

  @ApiProperty({ example: '923000000' })
  buyerReference!: string;

  @ApiProperty({ example: '924000000' })
  sellerReference!: string;

  @ApiProperty({ enum: EscrowStrategy, example: EscrowStrategy.STANDARD })
  escrowStrategy!: EscrowStrategy;

  @ApiProperty({ example: '2026-04-25T12:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-04-25T12:00:00.000Z' })
  updatedAt!: string;
}
