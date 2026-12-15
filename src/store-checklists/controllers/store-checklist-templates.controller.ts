import { Body, Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/index.js';
import { RequiresModule } from '../../common/decorators/requires-module.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { User } from '../../common/decorators/user.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { SaveChecklistBlockDto } from '../dto/save-checklist-block.dto.js';
import { StoreChecklistTemplatesService } from '../services/store-checklist-templates.service.js';

// Plantillas de las listas de chequeo: qué bloques y actividades llena cada
// nivel de la tienda. Las editan Super admin y Finanzas.
@ApiTags('store-checklists')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN, Role.FINANZAS)
@RequiresModule('dashboard.listas-chequeo')
@Controller('store-checklists/templates')
export class StoreChecklistTemplatesController {
  constructor(private readonly templates: StoreChecklistTemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'Todos los bloques (Servicio y Administrador) con sus actividades.' })
  findAll() {
    return this.templates.findAll();
  }

  @Put(':key')
  @ApiParam({ name: 'key', description: 'Clave del bloque (ej. administrador-mediodia). Si no existe, se crea.' })
  @ApiOperation({ summary: 'Crea o reemplaza un bloque: nombre, horario y actividades.' })
  @ApiResponse({ status: 400, description: 'Datos inválidos (horario al revés, ids repetidos, límites).' })
  save(@User() user: AuthenticatedUser, @Param('key') key: string, @Body() dto: SaveChecklistBlockDto) {
    return this.templates.save(key, dto, user.email);
  }

  @Delete(':key')
  @HttpCode(204)
  @ApiParam({ name: 'key', description: 'Clave del bloque.' })
  @ApiOperation({ summary: 'Quita un bloque. Lo ya marcado en días anteriores se conserva en el historial.' })
  @ApiResponse({ status: 404, description: 'El bloque no existe.' })
  remove(@Param('key') key: string) {
    return this.templates.remove(key);
  }
}
