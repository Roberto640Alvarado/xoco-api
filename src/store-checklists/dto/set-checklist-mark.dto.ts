import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { StoreChecklistStatus } from '../../generated/prisma/index.js';
import { CHECKLIST_ID_PATTERN as ID_PATTERN, CHECKLIST_NOTE_MAX } from '../constants/store-checklist.const.js';

/** La tienda marca una actividad de HOY (el día lo pone el servidor). */
export class SetChecklistMarkDto {
  @ApiProperty({ example: 'administrador-mediodia' })
  @IsString()
  @Matches(ID_PATTERN, { message: 'Bloque inválido.' })
  blockKey!: string;

  @ApiProperty({ example: 'md-01' })
  @IsString()
  @Matches(ID_PATTERN, { message: 'Actividad inválida.' })
  itemId!: string;

  @ApiProperty({ enum: StoreChecklistStatus, nullable: true, description: 'HECHO, NO, o null para quitar la marca.' })
  @ValidateIf((_, value) => value !== null)
  @IsEnum(StoreChecklistStatus, { message: 'El estado debe ser HECHO o NO.' })
  status!: StoreChecklistStatus | null;

  @ApiPropertyOptional({ example: 'El aire del salón no enfría; se reportó a mantenimiento.', description: 'Obligatoria cuando el estado es NO.' })
  @IsOptional()
  @IsString()
  @MaxLength(CHECKLIST_NOTE_MAX, { message: `La nota puede tener hasta ${CHECKLIST_NOTE_MAX} caracteres.` })
  note?: string;
}
