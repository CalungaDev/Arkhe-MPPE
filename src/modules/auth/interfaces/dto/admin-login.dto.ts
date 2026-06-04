import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';

export class AdminLoginDto {
  @ApiProperty({ example: 'admin' })
  @IsString()
  @Length(3, 120)
  username!: string;

  @ApiProperty({ example: 'AdminPass#123' })
  @IsString()
  @Length(8, 240)
  password!: string;

  @ApiPropertyOptional({ example: '123456' })
  @IsOptional()
  @IsString()
  @Length(4, 12)
  mfaCode?: string;
}
