import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateApiKeyDto {
  @ApiProperty({ example: 'ERP Xocolatísimo', description: 'Para qué sistema es la llave.' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'El nombre es obligatorio.' })
  @MinLength(3, { message: 'El nombre debe tener al menos 3 caracteres.' })
  @MaxLength(60, { message: 'El nombre puede tener hasta 60 caracteres.' })
  name: string;

  @ApiPropertyOptional({
    example: 365,
    description: 'Días de vigencia. Si no se envía, la llave no vence (se puede revocar en cualquier momento).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La duración debe ser un número entero de días.' })
  @Min(1, { message: 'La duración debe ser de al menos 1 día.' })
  @Max(3650, { message: 'La duración puede ser de hasta 3650 días.' })
  durationDays?: number;
}
