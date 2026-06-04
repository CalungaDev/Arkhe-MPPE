import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsEnum, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

export enum DisputeCategory {
  ITEM_DAMAGED = 'ITEM_DAMAGED',
  ITEM_NOT_RECEIVED = 'ITEM_NOT_RECEIVED',
  PAYMENT_NOT_RELEASED = 'PAYMENT_NOT_RELEASED',
  OTHER = 'OTHER',
}

export class OpenDisputeDto {
  @ApiProperty({
    enum: DisputeCategory,
    example: DisputeCategory.ITEM_DAMAGED,
  })
  @IsEnum(DisputeCategory, { message: 'category deve ser um tipo de disputa valido.' })
  category!: DisputeCategory;

  @ApiPropertyOptional({
    example: 'Comprador reportou que nao recebeu o item. Aguardando comprovativo de entrega.',
  })
  @IsOptional()
  @IsString({ message: 'reason deve ser uma string.' })
  @MaxLength(512, { message: 'reason deve ter no maximo 512 caracteres.' })
  reason?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['https://evidence.example/claim-photo-1.jpg'],
  })
  @IsOptional()
  @IsArray({ message: 'evidenceUrls deve ser uma lista de URLs.' })
  @IsUrl(
    { require_protocol: true },
    { each: true, message: 'Cada item de evidenceUrls deve ser uma URL valida com protocolo.' },
  )
  evidenceUrls?: string[];
}
