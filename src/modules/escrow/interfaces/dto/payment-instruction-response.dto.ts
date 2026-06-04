import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';

export class PaymentInstructionResponseDto {
  @ApiProperty({ example: '57f4f930-75e4-4cf0-99ec-8e247237741a' })
  id!: string;

  @ApiProperty({ example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  transactionId!: string;

  @ApiProperty({ enum: PaymentInstructionType, example: PaymentInstructionType.RELEASE })
  type!: PaymentInstructionType;

  @ApiProperty({ example: '25000000' })
  amountMinor!: string;

  @ApiProperty({ example: 'AOA' })
  currency!: string;

  @ApiProperty({
    enum: PaymentInstructionStatus,
    example: PaymentInstructionStatus.PROCESSING,
    description:
      'Technical instruction status. It does not mean funds were moved until the external executor confirms success.',
  })
  status!: PaymentInstructionStatus;

  @ApiProperty({ example: 'SANDBOX_PSP' })
  providerCode!: string;

  @ApiPropertyOptional({ example: 'sandbox_psp_release_f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  providerReference?: string | null;

  @ApiProperty({ example: 'release-9d67f9ef-a86b-442b-8a65-9ad69c0d9477' })
  idempotencyKey!: string;

  @ApiProperty({ example: '2026-04-25T12:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-04-25T12:00:00.000Z' })
  updatedAt!: string;

  @ApiPropertyOptional({ example: 'PROVIDER_TIMEOUT' })
  failureCode?: string | null;

  @ApiPropertyOptional({ example: 'Timeout ao confirmar pagamento no provedor.' })
  failureMessage?: string | null;
}
