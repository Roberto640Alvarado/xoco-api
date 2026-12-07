import { Module } from '@nestjs/common';
import { OdooModule } from '../odoo/odoo.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { StockRequestsModule } from '../stock-requests/stock-requests.module.js';
import { WeeklyReportsModule } from '../weekly-reports/weekly-reports.module.js';
import { NotificationsController } from './controllers/notifications.controller.js';
import { NotificationReadsRepository } from './repositories/notification-reads.repository.js';
import { NotificationsService } from './services/notifications.service.js';

// Campana de notificaciones del panel (solicitudes, movimientos e informe semanal, por rol).
@Module({
  imports: [OdooModule, InventoryModule, StockRequestsModule, WeeklyReportsModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationReadsRepository],
})
export class NotificationsModule {}
