import { Module } from '@nestjs/common';
import { OdooModule } from '../odoo/odoo.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { StockRequestsModule } from '../stock-requests/stock-requests.module.js';
import { WeeklyReportsModule } from '../weekly-reports/weekly-reports.module.js';
import { StoreChecklistsModule } from '../store-checklists/store-checklists.module.js';
import { NotificationsController } from './controllers/notifications.controller.js';
import { NotificationReadsRepository } from './repositories/notification-reads.repository.js';
import { NotificationsService } from './services/notifications.service.js';

// Campana de notificaciones del panel (solicitudes, movimientos, informe semanal, checklist cumplido y listas de chequeo, por rol).
@Module({
  imports: [OdooModule, InventoryModule, StockRequestsModule, WeeklyReportsModule, PermissionsModule, StoreChecklistsModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationReadsRepository],
})
export class NotificationsModule {}
