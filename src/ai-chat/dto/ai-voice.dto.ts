import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export const VOICE_OPTIONS = ['marin', 'cedar'] as const;
export const VOICE_QUALITIES = ['estandar', 'alta'] as const;

/** Cómo quiere sonar la llamada (el panel usa Marin con calidad alta). */
export class CreateAiVoiceSessionDto {
  @ApiPropertyOptional({ enum: VOICE_OPTIONS, default: 'marin', description: 'Las dos voces más naturales de OpenAI.' })
  @IsOptional()
  @IsIn(VOICE_OPTIONS)
  voice?: (typeof VOICE_OPTIONS)[number];

  @ApiPropertyOptional({ enum: VOICE_QUALITIES, default: 'alta', description: 'alta (por defecto) = gpt-realtime-2.1, la voz más natural; estandar = mini, unas 3 veces más barata.' })
  @IsOptional()
  @IsIn(VOICE_QUALITIES)
  quality?: (typeof VOICE_QUALITIES)[number];
}

/** Una herramienta que pidió el modelo de respaldo durante la llamada. */
export class AiVoiceToolCallDto {
  @ApiProperty({ example: 'xoco_ventas_por_tienda', description: 'Herramienta que pidió el modelo: las del conector (xoco_*, odoo_*) o las de pantalla (mostrar_tabla, mostrar_grafica, mostrar_nota).' })
  @IsString()
  @MaxLength(80)
  @Matches(/^[a-z][a-z0-9_]*$/, { message: 'Nombre de herramienta inválido.' })
  name!: string;

  @ApiPropertyOptional({ description: 'Argumentos de la herramienta (el JSON que mandó el modelo).', type: Object })
  @IsOptional()
  @IsObject()
  arguments?: Record<string, unknown>;
}

const MAX_TOKENS = 5_000_000;

/** Tokens de una llamada de voz (suma de los response.done), para el registro de gasto. */
export class AiVoiceUsageDto {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(MAX_TOKENS) inputTextTokens!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(MAX_TOKENS) inputAudioTokens!: number;
  @ApiProperty({ description: 'De los de entrada, cuántos de texto vinieron de caché.' }) @Type(() => Number) @IsInt() @Min(0) @Max(MAX_TOKENS) cachedTextTokens!: number;
  @ApiProperty({ description: 'De los de entrada, cuántos de audio vinieron de caché.' }) @Type(() => Number) @IsInt() @Min(0) @Max(MAX_TOKENS) cachedAudioTokens!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(MAX_TOKENS) outputTextTokens!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(MAX_TOKENS) outputAudioTokens!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(1000) responses!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(1000) toolCalls!: number;
  @ApiProperty({ description: 'Duración de la llamada en milisegundos.' }) @Type(() => Number) @IsInt() @Min(0) @Max(4 * 60 * 60 * 1000) durationMs!: number;

  @ApiProperty({ enum: ['OK', 'ERROR', 'DETENIDA'] })
  @IsIn(['OK', 'ERROR', 'DETENIDA'])
  status!: 'OK' | 'ERROR' | 'DETENIDA';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  errorMessage?: string;

  @ApiPropertyOptional({ enum: VOICE_QUALITIES, default: 'alta', description: 'Calidad con la que se abrió la llamada (cambia el precio).' })
  @IsOptional()
  @IsIn(VOICE_QUALITIES)
  quality?: (typeof VOICE_QUALITIES)[number];
}

/** Guarda la transcripción y lo mostrado en pantalla de una llamada propia. */
export class SaveAiVoiceCallDto {
  @ApiProperty({ description: 'Entradas de la llamada: { id, role, kind: text | table | chart | note, ... }.', type: [Object] })
  @IsArray()
  @ArrayMaxSize(400)
  @IsObject({ each: true })
  entries!: Record<string, unknown>[];

  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(4 * 60 * 60 * 1000) durationMs!: number;

  @ApiProperty({ enum: ['EN_CURSO', 'OK', 'DETENIDA', 'ERROR'] })
  @IsIn(['EN_CURSO', 'OK', 'DETENIDA', 'ERROR'])
  status!: 'EN_CURSO' | 'OK' | 'DETENIDA' | 'ERROR';
}

export class FindAiVoiceCallsQueryDto {
  @ApiPropertyOptional({ description: 'Busca en el nombre y en lo dicho.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
