import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RevokePartnerApiKeyDto {
  @ApiPropertyOptional({ example: 'Comprometimento suspeito da chave.' })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  reason?: string;
}
