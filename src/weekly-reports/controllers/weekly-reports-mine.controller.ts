import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/index.js';
import { RequiresModule } from '../../common/decorators/requires-module.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { User } from '../../common/decorators/user.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { FindWeeklyReportsQueryDto } from '../dto/find-weekly-reports-query.dto.js';
import { WeeklyReportsService } from '../services/weekly-reports.service.js';

// Informe semanal de la tienda (Vendedor): solo lo PUBLICADO y solo de su
// propia tienda — la tienda sale siempre de user.posConfigId, nunca de lo
// que mande el cliente.
@ApiTags('weekly-reports')
@ApiBearerAuth()
@Roles(Role.VENDEDOR)
@RequiresModule('dashboard.informe-semanal')
@Controller('weekly-reports/mine')
export class WeeklyReportsMineController {
  constructor(private readonly reportsService: WeeklyReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Informes semanales publicados para la tienda del usuario, paginado.' })
  list(@User() user: AuthenticatedUser, @Query() query: FindWeeklyReportsQueryDto) {
    return this.reportsService.listMine(user, query);
  }

  @Get(':id')
  @ApiParam({ name: 'id', description: 'Id del informe.' })
  @ApiOperation({ summary: 'Un informe publicado de la tienda del usuario, con sus KPIs congelados al publicarse.' })
  @ApiResponse({ status: 404, description: 'No existe, no está publicado o es de otra tienda.' })
  get(@User() user: AuthenticatedUser, @Param('id') id: string) {
    return this.reportsService.getMine(user, id);
  }
}
