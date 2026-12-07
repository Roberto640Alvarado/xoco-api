import { Module } from '@nestjs/common';
import { SalesModule } from '../sales/sales.module.js';
import { TicketGoalsController } from './controllers/ticket-goals.controller.js';
import { TicketGoalsService } from './services/ticket-goals.service.js';
import { TicketGoalsRepository } from './repositories/ticket-goals.repository.js';

@Module({
  imports: [SalesModule],
  controllers: [TicketGoalsController],
  providers: [TicketGoalsService, TicketGoalsRepository],
  // El informe semanal (WeeklyReportsModule) reusa el resumen de metas del mes.
  exports: [TicketGoalsService],
})
export class TicketGoalsModule {}
