import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { EscrowStrategy } from '../../domain/escrow-strategy';

export class CreateEscrowDto {
  @ApiPropertyOptional({ example: 'order_demo_001' })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  externalReference?: string;

  @ApiProperty({
    example: '25000000',
    description: 'Amount in minor units as a string. Example: 25000000 can represent Kz 250,000.00 if the partner uses 2 decimals.',
  })
  @IsString()
  @Matches(/^[1-9][0-9]{0,17}$/, { message: 'amountMinor must be a positive integer string.' })
  amountMinor!: string;

  @ApiProperty({ example: 'AOA' })
  @IsString()
  @Length(3, 3)
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @ApiProperty({ example: 'buyer_demo_001' })
  @IsString()
  @Length(3, 120)
  buyerReference!: string;

  @ApiProperty({ example: 'seller_demo_001' })
  @IsString()
  @Length(3, 120)
  sellerReference!: string;

  @ApiPropertyOptional({ example: 'Protected marketplace order for a pre-owned device.' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  description?: string;

  @ApiPropertyOptional({ example: '2026-05-01T18:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @ApiPropertyOptional({ example: { category: 'electronics', deliveryMode: 'courier' } })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'SANDBOX_PSP' })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  @Matches(/^[A-Z0-9][A-Z0-9-_]*$/)
  providerCode?: string;

  @ApiPropertyOptional({
    enum: EscrowStrategy,
    example: EscrowStrategy.PHYSICAL_OTP,
    description: 'Operational escrow strategy. Default: STANDARD.',
  })
  @IsOptional()
  @IsEnum(EscrowStrategy, { message: 'escrowStrategy must be a valid strategy.' })
  escrowStrategy?: EscrowStrategy;
}
