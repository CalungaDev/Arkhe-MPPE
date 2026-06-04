import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class ReleasePaymentDto {
  @ApiPropertyOptional({ example: 'SANDBOX_PSP' })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-_]*$/)
  provider?: string;
}
