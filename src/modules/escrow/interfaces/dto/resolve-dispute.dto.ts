import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsEnum, IsOptional, IsString, IsUUID, IsUrl, Length, Matches, MaxLength } from 'class-validator';

export enum DisputeResolution {
  RELEASE = 'RELEASE',
  REFUND = 'REFUND',
}

export class ResolveDisputeDto {
  @ApiProperty({ example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  @IsUUID()
  partnerId!: string;

  @ApiProperty({ enum: DisputeResolution, example: DisputeResolution.REFUND })
  @IsEnum(DisputeResolution, { message: 'resolution deve ser RELEASE ou REFUND.' })
  resolution!: DisputeResolution;

  @ApiPropertyOptional({ example: 'SANDBOX_PSP' })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  @Matches(/^[A-Z0-9][A-Z0-9-_]*$/)
  providerCode?: string;

  @ApiPropertyOptional({ example: 'Disputa resolvida a favor do comprador.' })
  @IsOptional()
  @IsString({ message: 'reason deve ser uma string.' })
  @MaxLength(512, { message: 'reason deve ter no maximo 512 caracteres.' })
  reason?: string;

  @ApiProperty({ example: 'Evidencias validadas; reembolso aprovado para proteger o comprador.' })
  @IsString({ message: 'decisionSummary deve ser uma string.' })
  @MaxLength(512, { message: 'decisionSummary deve ter no maximo 512 caracteres.' })
  decisionSummary!: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['https://evidence.example/admin-review-note-1.pdf'],
  })
  @IsOptional()
  @IsArray({ message: 'decisionEvidenceUrls deve ser uma lista de URLs.' })
  @IsUrl(
    { require_protocol: true },
    { each: true, message: 'Cada item de decisionEvidenceUrls deve ser uma URL valida com protocolo.' },
  )
  decisionEvidenceUrls?: string[];
}
