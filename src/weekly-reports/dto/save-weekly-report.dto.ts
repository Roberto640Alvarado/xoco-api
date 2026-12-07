import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsEnum, IsInt, IsObject, IsOptional, Min } from 'class-validator';
import { WeeklyReportSection } from '../enums/weekly-report-section.enum.js';
import { WeeklyReportBoardQueryDto } from './weekly-report-board-query.dto.js';

export class SaveWeeklyReportDto extends WeeklyReportBoardQueryDto {
  @ApiProperty({
    description: 'Documento del editor (Tiptap en JSON). Solo se aceptan los bloques del informe: títulos, párrafos, listas, citas, separadores y gráficas/tablas de Xoco IA.',
    example: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Buena semana para la tienda.' }] }] },
  })
  @IsObject({ message: 'El contenido del informe no tiene el formato esperado.' })
  content!: Record<string, unknown>;

  @ApiProperty({ example: 3, description: 'Versión con la que se abrió el borrador (0 si todavía no existe). Si otro admin guardó antes, responde 409.' })
  @IsInt()
  @Min(0)
  version!: number;

  @ApiPropertyOptional({
    enum: WeeklyReportSection,
    isArray: true,
    example: ['resumen', 'destacados', 'pagos'],
    description: 'Secciones de números que verá la tienda. Si no viene, se quedan las que ya tenía (todas en un informe nuevo).',
  })
  @IsOptional()
  @IsArray({ message: 'Las secciones deben ser una lista.' })
  @ArrayUnique({ message: 'Hay secciones repetidas.' })
  @IsEnum(WeeklyReportSection, { each: true, message: 'Hay una sección que no existe.' })
  sections?: WeeklyReportSection[];
}

export class PublishWeeklyReportDto {
  @ApiProperty({ example: 4, description: 'Versión del borrador que se está viendo: solo se publica si sigue siendo la última.' })
  @IsInt()
  @Min(1)
  version!: number;
}
