import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class MarkDeliveredDto {
  @ApiPropertyOptional({
    example: 'Mercadoria entregue ao comprador.',
    description: 'Motivo opcional para auditoria da marcacao operacional de DELIVERED.',
  })
  @IsOptional()
  @IsString({ message: 'reason deve ser uma string.' })
  @MaxLength(512, { message: 'reason deve ter no maximo 512 caracteres.' })
  reason?: string;

  @ApiPropertyOptional({
    example: '482913',
    description: 'OTP de entrega obrigatorio para escrows PHYSICAL_OTP.',
  })
  @IsOptional()
  @IsString({ message: 'deliveryOtp deve ser uma string.' })
  @MaxLength(32, { message: 'deliveryOtp deve ter no maximo 32 caracteres.' })
  deliveryOtp?: string;
}
