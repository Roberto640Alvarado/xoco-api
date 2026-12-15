import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/index.js';
import { RequiresModule } from '../../common/decorators/requires-module.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { User } from '../../common/decorators/user.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { ChecklistDayQueryDto, ChecklistWeekQueryDto } from '../dto/checklist-query.dto.js';
import { SetChecklistMarkDto } from '../dto/set-checklist-mark.dto.js';
import { StoreChecklistsService } from '../services/store-checklists.service.js';

// Listas de chequeo diarias. La tienda (Vendedor) ve y marca la de HOY de su
// propia tienda (el servidor fuerza user.posConfigId); Admin y Finanzas
// consultan cualquier tienda y el cumplimiento de la semana.
@ApiTags('store-checklists')
@ApiBearerAuth()
@RequiresModule('dashboard.listas-chequeo')
@Controller('store-checklists')
export class StoreChecklistsController {
  constructor(private readonly checklists: StoreChecklistsService) {}

  @Get('day')
  @Roles(Role.SUPER_ADMIN, Role.FINANZAS, Role.VENDEDOR)
  @ApiOperation({ summary: 'Hoja de un día: bloques de Servicio y Administrador con lo marcado (quién, cuándo, nota).' })
  @ApiQuery({ name: 'posConfigId', required: false, description: 'Obligatoria para Admin/Finanzas; la tienda siempre ve la suya.' })
  @ApiQuery({ name: 'date', required: false, description: 'YYYY-MM-DD (por defecto, hoy).' })
  @ApiResponse({ status: 400, description: 'Fecha inválida o futura, o falta la tienda.' })
  getDay(@User() user: AuthenticatedUser, @Query() query: ChecklistDayQueryDto) {
    return this.checklists.getDay(user, query);
  }

  @Put('day/marks')
  @Roles(Role.VENDEDOR)
  @ApiOperation({ summary: 'La tienda marca una actividad de hoy como HECHO o NO (con nota), o la desmarca (status null).' })
  @ApiResponse({ status: 200, description: 'La hoja de hoy actualizada.' })
  @ApiResponse({ status: 400, description: 'Falta la nota de un NO.' })
  @ApiResponse({ status: 404, description: 'La actividad ya no está en la plantilla.' })
  setMark(@User() user: AuthenticatedUser, @Body() dto: SetChecklistMarkDto) {
    return this.checklists.setMark(user, dto);
  }

  @Get('week')
  @Roles(Role.SUPER_ADMIN, Role.FINANZAS)
  @ApiOperation({ summary: 'Cumplimiento de la semana (lunes a domingo): tiendas × días, con lo hecho y lo marcado "No" por nivel.' })
  @ApiQuery({ name: 'date', required: false, description: 'Cualquier día de la semana (por defecto, la actual).' })
  getWeek(@Query() query: ChecklistWeekQueryDto) {
    return this.checklists.getWeek(query.date);
  }
}
