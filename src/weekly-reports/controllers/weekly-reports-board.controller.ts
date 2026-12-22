import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/index.js';
import { RequiresModule } from '../../common/decorators/requires-module.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { User } from '../../common/decorators/user.decorator.js';
import { FindStoreWeeklyReportsQueryDto } from '../dto/find-weekly-reports-query.dto.js';
import { PublishWeeklyReportDto, SaveWeeklyReportDto } from '../dto/save-weekly-report.dto.js';
import { WeekEndDto, WeeklyReportBoardQueryDto } from '../dto/weekly-report-board-query.dto.js';
import { WeeklyReportsService } from '../services/weekly-reports.service.js';

// Pizarra semanal: Super admin y Finanzas arman aquí el informe de cada
// tienda. La tienda (Vendedor) nunca entra a estas rutas: ella solo ve lo
// publicado en WeeklyReportsMineController.
@ApiTags('weekly-reports')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN, Role.FINANZAS)
@RequiresModule('dashboard.pizarra-semanal')
@Controller('weekly-reports/board')
export class WeeklyReportsBoardController {
  constructor(private readonly reportsService: WeeklyReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Borrador del informe de una tienda para una semana (sábado a viernes). Si todavía no existe, devuelve uno vacío con id null y version 0.' })
  @ApiResponse({ status: 200, description: 'Borrador, estado de publicación y versión.' })
  @ApiResponse({ status: 404, description: 'La tienda no existe o está inactiva.' })
  getBoard(@Query() query: WeeklyReportBoardQueryDto) {
    return this.reportsService.getBoard(query.posConfigId, query.weekEnd);
  }

  @Put()
  @ApiOperation({ summary: 'Guarda el borrador (guardado automático). Usa la versión con la que se abrió: si otro usuario guardó antes, responde 409 y no pisa sus cambios.' })
  @ApiResponse({ status: 200, description: 'Borrador guardado, con su nueva versión.' })
  @ApiResponse({ status: 400, description: 'El contenido trae bloques o formatos que el informe no permite.' })
  @ApiResponse({ status: 409, description: 'Otro usuario guardó cambios mientras se editaba.' })
  save(@Body() dto: SaveWeeklyReportDto, @User('email') email: string) {
    return this.reportsService.save(dto, email);
  }

  @Get('week')
  @ApiOperation({ summary: 'Estado del informe de cada tienda activa en una semana (sin empezar, borrador, publicado, cambios sin publicar).' })
  weekOverview(@Query() query: WeekEndDto) {
    return this.reportsService.weekOverview(query.weekEnd);
  }

  @Get('history')
  @ApiOperation({ summary: 'Semanas guardadas de una tienda, paginado (más reciente primero por defecto), con cuántas tareas del checklist cumplió la tienda.' })
  history(@Query() query: FindStoreWeeklyReportsQueryDto) {
    return this.reportsService.storeHistory(query.posConfigId, query);
  }

  @Get('kpis')
  @ApiOperation({
    summary: 'KPIs de la semana para una tienda: venta, órdenes y ticket promedio contra la semana anterior, venta por día, efectivo vs. otros medios, top 5 productos y avance de las metas del mes.',
  })
  kpis(@Query() query: WeeklyReportBoardQueryDto) {
    return this.reportsService.kpis(query.posConfigId, query.weekEnd);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Id del informe.' })
  @ApiOperation({ summary: 'Publica el borrador a la tienda y congela los KPIs de la semana. Solo publica si la versión enviada sigue siendo la última.' })
  @ApiResponse({ status: 409, description: 'El borrador cambió desde que se abrió.' })
  publish(@Param('id') id: string, @Body() dto: PublishWeeklyReportDto, @User('email') email: string) {
    return this.reportsService.publish(id, dto.version, email);
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Id del informe.' })
  @ApiOperation({ summary: 'Retira la publicación: la tienda deja de ver el informe. El borrador se conserva.' })
  unpublish(@Param('id') id: string) {
    return this.reportsService.unpublish(id);
  }
}
