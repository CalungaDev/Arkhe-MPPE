import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class MarkDispatchedDto {
  @ApiPropertyOptional({
    example: 'Mercadoria preparada e entregue ao operador logistico.',
    description: 'Motivo opcional para auditoria da marcacao operacional de DISPATCHED.',
  })
  @IsOptional()
  @IsString({ message: 'reason deve ser uma string.' })
  @MaxLength(512, { message: 'reason deve ter no maximo 512 caracteres.' })
  reason?: string;
}
