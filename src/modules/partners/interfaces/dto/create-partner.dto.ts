import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SUPPORTED_API_SCOPES } from '../../../../common/constants/api-scopes';
import {
  ArrayMinSize,
  ArrayUnique,
  IsBoolean,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreatePartnerDto {
  @ApiProperty({ example: 'partner_demo_001' })
  @IsString()
  @Length(2, 160)
  name!: string;

  @ApiProperty({ example: 'partner-demo-001' })
  @IsString()
  @Length(2, 80)
  @Matches(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/)
  code!: string;

  @ApiPropertyOptional({ example: 'https://partner.example.com/webhooks/arkhe' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  webhookUrl?: string;

  @ApiPropertyOptional({
    example: ['203.0.113.10', '198.51.100.0/24'],
    description:
      'Partner IP/CIDR allowlist. In production, partners without a valid allowlist are blocked by fail-closed policy.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  allowedIps?: string[];

  @ApiPropertyOptional({ example: ['escrows:create', 'escrows:read', 'escrows:transition'] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(SUPPORTED_API_SCOPES, { each: true })
  scopes?: string[];

  @ApiPropertyOptional({
    example: true,
    description:
      'When true, this initial API key requires HMAC request signing via x-timestamp/x-nonce/x-signature. The production default is true.',
  })
  @IsOptional()
  @IsBoolean()
  requestSignatureRequired?: boolean;

  @ApiProperty({
    example: 'SANDBOX_PSP',
    description: 'Default provider code already integrated and registered in the engine for this environment.',
  })
  @IsString()
  @Length(2, 80)
  @Matches(/^[A-Z0-9][A-Z0-9-_]*$/)
  defaultProviderCode!: string;
}
