import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString, Min, Validate, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { isFriday } from '../utils/report-week.util.js';

@ValidatorConstraint({ name: 'isWeekEnd', async: false })
export class IsWeekEndConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isFriday(value);
  }

  defaultMessage(): string {
    return 'La semana se indica con su viernes (YYYY-MM-DD).';
  }
}

export class WeekEndDto {
  @ApiProperty({ example: '2026-12-04', description: 'Viernes con el que cierra la semana (sábado a viernes), día local de la tienda.' })
  @IsString()
  @Validate(IsWeekEndConstraint)
  weekEnd!: string;
}

export class WeeklyReportBoardQueryDto extends WeekEndDto {
  @ApiProperty({ example: 12, description: 'Tienda (pos.config de Odoo). 0 = "Todas las tiendas": un solo informe que al publicarse se manda a cada tienda con sus números.' })
  @Type(() => Number)
  @IsInt({ message: 'posConfigId debe ser un número entero.' })
  @Min(0)
  posConfigId!: number;
}
