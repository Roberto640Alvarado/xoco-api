import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, Min } from 'class-validator';

export class SetWeeklyReportAccessDto {
  @ApiProperty({ example: true, description: 'true muestra el Informe semanal a los Vendedores de la tienda; false lo oculta.' })
  @IsBoolean({ message: 'Indica si se habilita (true) o se oculta (false).' })
  enabled: boolean;
}

export class SetManyWeeklyReportAccessDto extends SetWeeklyReportAccessDto {
  @ApiProperty({ example: [1, 2], description: 'Tiendas (posConfigId) a cambiar de una vez, ej. "Habilitar todas".' })
  @IsArray({ message: 'Indica las tiendas a cambiar.' })
  @ArrayMinSize(1, { message: 'Indica al menos una tienda.' })
  @ArrayMaxSize(100, { message: 'Son demasiadas tiendas en una sola llamada.' })
  @IsInt({ each: true, message: 'Cada tienda debe ser un id numérico.' })
  @Min(1, { each: true, message: 'Cada tienda debe ser un id válido.' })
  posConfigIds: number[];
}
