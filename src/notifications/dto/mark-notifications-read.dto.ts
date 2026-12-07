import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, MaxLength } from 'class-validator';

export class MarkNotificationsReadDto {
  @ApiProperty({ example: ['report-6650f0c2a1b2c3d4e5f60718-1733352000000'], description: 'Ids de las notificaciones que el usuario abrió.' })
  @IsArray({ message: 'Indica las notificaciones a marcar.' })
  @ArrayMinSize(1, { message: 'Indica al menos una notificación.' })
  @ArrayMaxSize(100, { message: 'Son demasiadas notificaciones en una sola llamada.' })
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  ids!: string[];
}
