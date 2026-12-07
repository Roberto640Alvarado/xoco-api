import { Body, Controller, Get, Param, ParseIntPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/index.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { User } from '../../common/decorators/user.decorator.js';
import { SetManyWeeklyReportAccessDto, SetWeeklyReportAccessDto } from '../dto/set-weekly-report-access.dto.js';
import { WeeklyReportAccessService } from '../services/weekly-report-access.service.js';

// Qué tiendas ven el Informe semanal. Cualquier rol del panel puede LEERLO
// (el menú del Vendedor y la Pizarra lo necesitan); solo SUPER_ADMIN lo
// cambia. Sin @RequiresModule a propósito: no es una pantalla, es la bandera
// que decide si se muestra (igual que la habilitación de Inventario).
@ApiTags('weekly-reports')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN, Role.FINANZAS, Role.VENDEDOR)
@Controller('weekly-reports/access')
export class WeeklyReportsAccessController {
  constructor(private readonly accessService: WeeklyReportAccessService) {}

  @Get()
  @ApiOperation({ summary: 'Tiendas cuyos Vendedores ven el Informe semanal.' })
  findAccess() {
    return this.accessService.findAccess();
  }

  @Put()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Muestra u oculta el Informe semanal en varias tiendas de una vez (ej. "Habilitar todas").' })
  @ApiResponse({ status: 400, description: 'Lista de tiendas vacía o inválida.' })
  setMany(@Body() dto: SetManyWeeklyReportAccessDto, @User('email') updatedByEmail: string) {
    return this.accessService.setEnabled(dto.posConfigIds, dto.enabled, updatedByEmail);
  }

  @Put(':posConfigId')
  @Roles(Role.SUPER_ADMIN)
  @ApiParam({ name: 'posConfigId', description: 'Tienda (pos.config de Odoo).' })
  @ApiOperation({
    summary: 'Muestra u oculta el Informe semanal a los Vendedores de una tienda.',
    description: 'Ocultarlo no borra informes: Admin y Finanzas siguen armándolos en la Pizarra y la tienda los ve cuando se vuelva a habilitar.',
  })
  setOne(@Param('posConfigId', ParseIntPipe) posConfigId: number, @Body() dto: SetWeeklyReportAccessDto, @User('email') updatedByEmail: string) {
    return this.accessService.setEnabled([posConfigId], dto.enabled, updatedByEmail);
  }
}
