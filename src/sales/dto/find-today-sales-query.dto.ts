import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Matches, Min, ValidateIf } from 'class-validator';
import { TodayCompare } from '../enums/today-compare.enum.js';

export class FindTodaySalesQueryDto {
  @ApiPropertyOptional({ description: 'id de pos.config (tienda). Sin valor, todas las tiendas. Para un Vendedor se ignora: siempre su tienda.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  posConfigId?: number;

  @ApiPropertyOptional({
    enum: TodayCompare,
    default: TodayCompare.SEMANA,
    description: 'Contra qué día comparar, hasta la misma hora: semana (mismo día de la semana pasada), ayer, mes (mismo día del mes anterior), anio (misma fecha del año pasado) o fecha (el día de compareDate).',
  })
  @IsOptional()
  @IsEnum(TodayCompare, { message: 'La comparación debe ser semana, ayer, mes, anio o fecha.' })
  compare: TodayCompare = TodayCompare.SEMANA;

  @ApiPropertyOptional({ description: 'Día contra el que comparar (YYYY-MM-DD, anterior a hoy). Obligatorio cuando compare=fecha.' })
  @ValidateIf((dto: FindTodaySalesQueryDto) => dto.compare === TodayCompare.FECHA || dto.compareDate !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Elige el día con que comparar (YYYY-MM-DD).' })
  compareDate?: string;
}
