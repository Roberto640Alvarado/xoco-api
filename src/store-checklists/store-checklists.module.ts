import { Module } from '@nestjs/common';
import { SalesModule } from '../sales/sales.module.js';
import { UsersModule } from '../users/users.module.js';
import { StoreChecklistTemplatesController } from './controllers/store-checklist-templates.controller.js';
import { StoreChecklistsController } from './controllers/store-checklists.controller.js';
import { StoreChecklistBlocksRepository } from './repositories/store-checklist-blocks.repository.js';
import { StoreChecklistMarksRepository } from './repositories/store-checklist-marks.repository.js';
import { StoreChecklistTemplatesService } from './services/store-checklist-templates.service.js';
import { StoreChecklistsService } from './services/store-checklists.service.js';

// Listas de chequeo diarias de las tiendas (Servicio y Administrador).
@Module({
  imports: [SalesModule, UsersModule],
  controllers: [StoreChecklistsController, StoreChecklistTemplatesController],
  providers: [StoreChecklistsService, StoreChecklistTemplatesService, StoreChecklistBlocksRepository, StoreChecklistMarksRepository],
  exports: [StoreChecklistsService],
})
export class StoreChecklistsModule {}
