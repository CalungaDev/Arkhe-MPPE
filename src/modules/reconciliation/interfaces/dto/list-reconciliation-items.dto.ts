import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ReconciliationMismatchType, ReconciliationSeverity } from '@prisma/client';
import { IsEnum, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export class ListReconciliationItemsQueryDto {
  @ApiPropertyOptional({ enum: ReconciliationSeverity })
  @IsOptional()
  @IsEnum(ReconciliationSeverity)
  severity?: ReconciliationSeverity;

  @ApiPropertyOptional({ enum: ReconciliationMismatchType })
  @IsOptional()
  @IsEnum(ReconciliationMismatchType)
  mismatchType?: ReconciliationMismatchType;

  @ApiPropertyOptional({ enum: ['OPEN', 'RESOLVED'] })
  @IsOptional()
  @IsIn(['OPEN', 'RESOLVED'])
  status?: 'OPEN' | 'RESOLVED';

  @ApiPropertyOptional({ example: 100, default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  take?: number;
}
