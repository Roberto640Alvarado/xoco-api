import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { WeeklyReportSort } from '../enums/weekly-report-status.enum.js';

export class FindWeeklyReportsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 12, maximum: 52 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(52)
  limit: number = 12;

  @ApiPropertyOptional({ enum: WeeklyReportSort, default: WeeklyReportSort.RECENT, description: '"recent" = semana más reciente primero.' })
  @IsOptional()
  @IsEnum(WeeklyReportSort)
  sort: WeeklyReportSort = WeeklyReportSort.RECENT;
}

export class FindStoreWeeklyReportsQueryDto extends FindWeeklyReportsQueryDto {
  @ApiProperty({ example: 12, description: 'Tienda (pos.config de Odoo).' })
  @Type(() => Number)
  @IsInt({ message: 'posConfigId debe ser un número entero.' })
  @Min(1)
  posConfigId!: number;
}
