import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class SandboxInstructionActionDto {
  @ApiProperty({ example: 'Simulacao controlada de confirmacao PSP em sandbox.' })
  @IsString({ message: 'reason deve ser uma string.' })
  @MaxLength(512, { message: 'reason deve ter no maximo 512 caracteres.' })
  reason!: string;

  @ApiPropertyOptional({ example: 'evt_01JAK6FNG76C1M9E38Y0A7B9M8' })
  @IsOptional()
  @IsString()
  @Length(3, 160)
  providerEventId?: string;
}
