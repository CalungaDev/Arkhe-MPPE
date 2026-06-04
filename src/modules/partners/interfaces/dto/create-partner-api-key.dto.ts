import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SUPPORTED_API_SCOPES } from '../../../../common/constants/api-scopes';
import { ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsISO8601, IsOptional, IsString, Length } from 'class-validator';

export class CreatePartnerApiKeyDto {
  @ApiProperty({ example: 'rotacao-q2-2026' })
  @IsString()
  @Length(3, 120)
  name!: string;

  @ApiPropertyOptional({ example: ['escrows:create', 'escrows:read', 'escrows:transition'] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(SUPPORTED_API_SCOPES, { each: true })
  scopes?: string[];

  @ApiPropertyOptional({ example: '2026-04-27T00:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  notBefore?: string;

  @ApiPropertyOptional({ example: '2026-07-01T00:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @ApiPropertyOptional({
    example: true,
    description:
      'Quando true, esta API key exige assinatura HMAC por request via x-timestamp/x-nonce/x-signature. O default em producao e true.',
  })
  @IsOptional()
  @IsBoolean()
  requestSignatureRequired?: boolean;
}
