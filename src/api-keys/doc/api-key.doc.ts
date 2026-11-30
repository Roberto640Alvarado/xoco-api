import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

export enum ApiKeyStatus {
  ACTIVA = 'ACTIVA',
  VENCIDA = 'VENCIDA',
  REVOCADA = 'REVOCADA',
}

// Una llave ya creada: nunca expone la llave completa ni su hash.
export class ApiKeyDoc {
  @ApiProperty() @Expose() id: string;

  @ApiProperty({ example: 'ERP Xocolatísimo' }) @Expose() name: string;

  @ApiProperty({ example: 'xoco_sk_Ab12••••wxyz' }) @Expose() maskedKey: string;

  @ApiProperty({ enum: ApiKeyStatus }) @Expose() status: ApiKeyStatus;

  @ApiProperty() @Expose() createdByEmail: string;

  @ApiProperty() @Expose() createdAt: Date;

  @ApiProperty({ nullable: true, type: Date }) @Expose() expiresAt: Date | null;

  @ApiProperty({ nullable: true, type: Date }) @Expose() lastUsedAt: Date | null;

  @ApiProperty({ nullable: true, type: Date }) @Expose() revokedAt: Date | null;

  @ApiProperty({ nullable: true, type: String }) @Expose() revokedByEmail: string | null;
}

// Respuesta de POST /api-keys: la única vez que se ve la llave completa.
export class CreatedApiKeyDoc extends ApiKeyDoc {
  @ApiProperty({ example: 'xoco_sk_…', description: 'La llave completa. Cópiala ahora: no se vuelve a mostrar.' })
  @Expose()
  apiKey: string;
}
