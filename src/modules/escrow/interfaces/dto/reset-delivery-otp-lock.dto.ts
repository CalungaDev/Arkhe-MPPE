import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ResetDeliveryOtpLockDto {
  @ApiProperty({ example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
  @IsUUID('4', { message: 'partnerId deve ser um UUID valido.' })
  partnerId!: string;

  @ApiPropertyOptional({ example: 'Reset administrativo apos validacao manual da entrega.' })
  @IsOptional()
  @IsString({ message: 'reason deve ser uma string.' })
  @MaxLength(512, { message: 'reason deve ter no maximo 512 caracteres.' })
  reason?: string;
}
