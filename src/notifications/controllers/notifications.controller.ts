import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/index.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { User } from '../../common/decorators/user.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { FindNotificationsQueryDto } from '../dto/find-notifications-query.dto.js';
import { MarkNotificationsReadDto } from '../dto/mark-notifications-read.dto.js';
import { NotificationsService } from '../services/notifications.service.js';

@ApiTags('notifications')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN, Role.FINANZAS, Role.VENDEDOR, Role.PLANTA)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Notificaciones del usuario según su rol (solicitudes de stock, movimientos de inventario e informes semanales), con cuáles ya leyó.',
  })
  find(@User() user: AuthenticatedUser, @Query() query: FindNotificationsQueryDto) {
    return this.notificationsService.find(user, query.sinceMovements ? new Date(query.sinceMovements) : undefined);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Marca como leídas las notificaciones que el usuario abrió.' })
  markRead(@User() user: AuthenticatedUser, @Body() dto: MarkNotificationsReadDto) {
    return this.notificationsService.markRead(user, dto.ids);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Marca como leídas todas las notificaciones que hoy le salen al usuario. Devuelve la lista actualizada.' })
  markAllRead(@User() user: AuthenticatedUser, @Query() query: FindNotificationsQueryDto) {
    return this.notificationsService.markAllRead(user, query.sinceMovements ? new Date(query.sinceMovements) : undefined);
  }
}
