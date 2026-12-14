import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsObject, IsOptional, IsString, Matches, MaxLength, Min, ValidateNested } from 'class-validator';
import { CHECKLIST_DESCRIPTION_MAX, CHECKLIST_MAX_ITEMS, CHECKLIST_TITLE_MAX } from '../utils/report-checklist.util.js';
import { WeeklyReportSection } from '../enums/weekly-report-section.enum.js';
import { WeeklyReportBoardQueryDto } from './weekly-report-board-query.dto.js';

/** Una tarea del checklist para la tienda. */
export class ChecklistItemDto {
  @ApiProperty({ example: 'k3f9a2', description: 'Id de la tarea (lo genera la Pizarra; se conserva al editar).' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,40}$/, { message: 'Una tarea del checklist tiene un id inválido.' })
  id!: string;

  @ApiProperty({ example: 'Cambiar la vitrina navideña', description: `Qué hacer (hasta ${CHECKLIST_TITLE_MAX} caracteres). En el borrador puede ir vacío; al publicar se omiten las tareas sin título.` })
  @IsString()
  @MaxLength(CHECKLIST_TITLE_MAX, { message: `El título de una tarea puede tener hasta ${CHECKLIST_TITLE_MAX} caracteres.` })
  title!: string;

  @ApiPropertyOptional({ example: 'Usar los adornos que llegaron de Planta y tomar foto.', description: `Detalle (hasta ${CHECKLIST_DESCRIPTION_MAX} caracteres).` })
  @IsOptional()
  @IsString()
  @MaxLength(CHECKLIST_DESCRIPTION_MAX, { message: `La descripción de una tarea puede tener hasta ${CHECKLIST_DESCRIPTION_MAX} caracteres.` })
  description?: string;
}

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

  @ApiPropertyOptional({
    type: [ChecklistItemDto],
    description: `Checklist de tareas para la tienda (hasta ${CHECKLIST_MAX_ITEMS}). Si no viene, se queda el que ya tenía.`,
  })
  @IsOptional()
  @IsArray({ message: 'El checklist debe ser una lista.' })
  @ArrayMaxSize(CHECKLIST_MAX_ITEMS, { message: `El checklist puede tener hasta ${CHECKLIST_MAX_ITEMS} tareas.` })
  @ValidateNested({ each: true })
  @Type(() => ChecklistItemDto)
  checklist?: ChecklistItemDto[];
}

export class PublishWeeklyReportDto {
  @ApiProperty({ example: 4, description: 'Versión del borrador que se está viendo: solo se publica si sigue siendo la última.' })
  @IsInt()
  @Min(1)
  version!: number;
}

/** La tienda marca (o desmarca) una tarea del checklist. */
export class SetChecklistItemDto {
  @ApiProperty({ example: true, description: 'true = ya la cumplió (avisa a Admin/Finanzas); false = la desmarca.' })
  @IsBoolean({ message: 'Indica si la tarea está hecha (true o false).' })
  done!: boolean;
}
