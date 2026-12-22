import { Module } from '@nestjs/common';
import { OdooConfigRepository } from './repositories/odoo-config.repository.js';
import { OdooRepository } from './repositories/odoo.repository.js';
import { OdooService } from './services/odoo.service.js';
import { OdooConfigService } from './services/odoo-config.service.js';
import { OdooConfigController } from './controllers/odoo-config.controller.js';
import { ComboBoxesService } from './services/combo-boxes.service.js';

@Module({
  controllers: [OdooConfigController],
  providers: [OdooConfigRepository, OdooRepository, OdooService, OdooConfigService, ComboBoxesService],
  // ComboBoxesService: sabores de las cajas de bombones (Inventario y Tickets).
  exports: [OdooService, ComboBoxesService],
})
export class OdooModule {}
