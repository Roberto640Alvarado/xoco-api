import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { StoreChecklistLevel } from '../../generated/prisma/index.js';
import { CHECKLIST_ACTIVITY_TITLE_MAX, CHECKLIST_BLOCK_LABEL_MAX, CHECKLIST_BLOCK_MAX_ITEMS, CHECKLIST_ID_PATTERN as ID_PATTERN } from '../constants/store-checklist.const.js';
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Una actividad del bloque. */
export class ChecklistActivityDto {
  @ApiProperty({ example: 'am-01', description: 'Id de la actividad (se conserva al editar para no perder lo marcado).' })
  @IsString()
  @Matches(ID_PATTERN, { message: 'Una actividad tiene un id inválido.' })
  id!: string;

  @ApiProperty({ example: 'Verificar que todos los equipos funcionen' })
  @IsString()
  @MinLength(1, { message: 'Cada actividad necesita un texto.' })
  @MaxLength(CHECKLIST_ACTIVITY_TITLE_MAX, { message: `Una actividad puede tener hasta ${CHECKLIST_ACTIVITY_TITLE_MAX} caracteres.` })
  title!: string;

  @ApiPropertyOptional({ example: 10, description: 'Minutos estimados.' })
  @IsOptional()
  @IsInt({ message: 'Los minutos deben ser un número entero.' })
  @Min(1, { message: 'Los minutos deben ser al menos 1.' })
  @Max(600, { message: 'Los minutos no pueden pasar de 600.' })
  minutes?: number | null;
}

/** Crea o reemplaza un bloque de la plantilla (PUT /store-checklists/templates/:key). */
export class SaveChecklistBlockDto {
  @ApiProperty({ enum: StoreChecklistLevel, description: 'Nivel de la tienda que llena el bloque.' })
  @IsEnum(StoreChecklistLevel, { message: 'El nivel debe ser Servicio o Administrador.' })
  level!: StoreChecklistLevel;

  @ApiProperty({ example: 'Mediodía' })
  @IsString()
  @MinLength(1, { message: 'El bloque necesita un nombre.' })
  @MaxLength(CHECKLIST_BLOCK_LABEL_MAX, { message: `El nombre del bloque puede tener hasta ${CHECKLIST_BLOCK_LABEL_MAX} caracteres.` })
  label!: string;

  @ApiPropertyOptional({ example: '12:00', description: 'Hora de inicio (HH:mm, El Salvador). Con hora, la tienda recibe el aviso cuando se acerca.' })
  @IsOptional()
  @Matches(TIME_PATTERN, { message: 'La hora de inicio debe tener el formato HH:mm.' })
  startTime?: string | null;

  @ApiPropertyOptional({ example: '14:00', description: 'Hora de fin (HH:mm).' })
  @IsOptional()
  @Matches(TIME_PATTERN, { message: 'La hora de fin debe tener el formato HH:mm.' })
  endTime?: string | null;

  @ApiProperty({ example: 2, description: 'Orden dentro del nivel.' })
  @IsInt()
  @Min(0)
  @Max(99)
  order!: number;

  @ApiProperty({ type: [ChecklistActivityDto] })
  @IsArray()
  @ArrayMaxSize(CHECKLIST_BLOCK_MAX_ITEMS, { message: `Un bloque puede tener hasta ${CHECKLIST_BLOCK_MAX_ITEMS} actividades.` })
  @ValidateNested({ each: true })
  @Type(() => ChecklistActivityDto)
  items!: ChecklistActivityDto[];
}
