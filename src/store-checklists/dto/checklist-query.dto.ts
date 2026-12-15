import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Min } from 'class-validator';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Hoja de un día. La tienda siempre ve la suya (el servidor fuerza su tienda). */
export class ChecklistDayQueryDto {
  @ApiPropertyOptional({ example: 1, description: 'Tienda (pos.config). Obligatoria para Admin y Finanzas; se ignora para la tienda.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La tienda no es válida.' })
  @Min(1, { message: 'La tienda no es válida.' })
  posConfigId?: number;

  @ApiPropertyOptional({ example: '2026-12-14', description: 'Día (YYYY-MM-DD, hora de El Salvador). Por defecto, hoy.' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'La fecha debe tener el formato YYYY-MM-DD.' })
  date?: string;
}

/** Cumplimiento de una semana (lunes a domingo). */
export class ChecklistWeekQueryDto {
  @ApiPropertyOptional({ example: '2026-12-14', description: 'Cualquier día de la semana; se toma su lunes. Por defecto, la semana actual.' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'La fecha debe tener el formato YYYY-MM-DD.' })
  date?: string;
}
