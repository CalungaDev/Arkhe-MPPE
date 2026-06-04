import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ResolveReconciliationItemDto {
  @ApiProperty({ example: 'Investigado e confirmado como divergencia operacional.' })
  @IsString()
  @MinLength(3)
  @MaxLength(512)
  note!: string;
}
