import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentInstructionStatus, PaymentInstructionType } from '@prisma/client';
import { IsEnum, IsISO8601, IsObject, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';

export class ProviderWebhookEventDto {
  @ApiPropertyOptional({ example: 'evt_demo_001' })
  @IsOptional()
  @IsString()
  @Length(3, 160)
  providerEventId?: string;

  @ApiProperty({ example: 'SANDBOX_PSP' })
  @IsString()
  @Length(2, 80)
  @Matches(/^[A-Z0-9][A-Z0-9-_]*$/)
  providerCode!: string;

  @ApiProperty({ example: 'partner_demo_001' })
  @IsUUID()
  partnerId!: string;

  @ApiProperty({ example: 'payment.deposit.confirmed' })
  @IsString()
  @Length(3, 120)
  eventType!: string;

  @ApiProperty({ example: 'escrow_demo_001' })
  @IsUUID()
  transactionId!: string;

  @ApiProperty({ example: 'payment_instruction_001' })
  @IsUUID()
  paymentInstructionId!: string;

  @ApiProperty({ enum: PaymentInstructionType, example: PaymentInstructionType.RELEASE })
  @IsEnum(PaymentInstructionType)
  instructionType!: PaymentInstructionType;

  @ApiProperty({
    enum: PaymentInstructionStatus,
    example: PaymentInstructionStatus.SUCCEEDED,
    description: 'Technical instruction status confirmed by the external executor; Arkhe only records and reacts to it.',
  })
  @IsEnum(PaymentInstructionStatus)
  instructionStatus!: PaymentInstructionStatus;

  @ApiProperty({ example: 'executor_ref_001' })
  @IsString()
  @Length(3, 160)
  providerReference?: string;

  @ApiProperty({
    example: '25000000',
    description: 'Monetary amount reported by the executor in minor units.',
  })
  @IsString()
  @Matches(/^[1-9][0-9]{0,17}$|^0$/)
  amountMinor!: string;

  @ApiProperty({ example: 'AOA' })
  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @ApiProperty({ example: '2026-05-26T12:30:45.000Z' })
  @IsISO8601()
  occurredAt!: string;

  @ApiPropertyOptional({ example: 'Funding confirmation received from the executor.' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  reason?: string;

  @ApiPropertyOptional({ example: { providerAmountMinor: '25000000', providerCurrency: 'AOA' } })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
