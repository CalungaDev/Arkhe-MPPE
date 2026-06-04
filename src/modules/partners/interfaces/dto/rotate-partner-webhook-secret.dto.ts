import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';

export class RotatePartnerWebhookSecretDto {
  @ApiPropertyOptional({
    example: 'Rotacao programada de credenciais por politica interna.',
    description: 'Motivo opcional para auditoria operacional.',
  })
  @IsOptional()
  @IsString()
  @Length(2, 240)
  reason?: string;
}

