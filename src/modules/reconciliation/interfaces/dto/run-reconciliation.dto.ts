import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

export class RunReconciliationDto {
  @ApiProperty({ example: 'fce4f735-926d-4a0e-a0d9-7efd39f31201' })
  @IsUUID()
  partnerId!: string;

  @ApiPropertyOptional({ example: 'SANDBOX_PSP' })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  @Matches(/^[A-Z0-9][A-Z0-9-_]*$/)
  providerCode?: string;

  @ApiPropertyOptional({ example: '2026-04-26T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  businessDate?: string;
}
