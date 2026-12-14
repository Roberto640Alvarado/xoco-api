import { Module } from '@nestjs/common';
import { GoalsModule } from '../goals/goals.module.js';
import { SalesGoalsModule } from '../sales-goals/sales-goals.module.js';
import { SalesModule } from '../sales/sales.module.js';
import { TicketGoalsModule } from '../ticket-goals/ticket-goals.module.js';
import { WeeklyReportsAccessController } from './controllers/weekly-reports-access.controller.js';
import { WeeklyReportsBoardController } from './controllers/weekly-reports-board.controller.js';
import { WeeklyReportsMineController } from './controllers/weekly-reports-mine.controller.js';
import { WeeklyChecklistChecksRepository } from './repositories/weekly-checklist-checks.repository.js';
import { WeeklyReportAccessRepository } from './repositories/weekly-report-access.repository.js';
import { WeeklyReportsRepository } from './repositories/weekly-reports.repository.js';
import { WeeklyReportAccessService } from './services/weekly-report-access.service.js';
import { WeeklyReportKpisService } from './services/weekly-report-kpis.service.js';
import { WeeklyReportsService } from './services/weekly-reports.service.js';

// Informe semanal por tienda: Pizarra (Admin/Finanzas), Informe (Vendedor)
// y qué tiendas lo ven (Administración).
@Module({
  imports: [SalesModule, GoalsModule, SalesGoalsModule, TicketGoalsModule],
  controllers: [WeeklyReportsAccessController, WeeklyReportsBoardController, WeeklyReportsMineController],
  providers: [WeeklyReportsService, WeeklyReportKpisService, WeeklyReportsRepository, WeeklyReportAccessService, WeeklyReportAccessRepository, WeeklyChecklistChecksRepository],
  exports: [WeeklyReportsService],
})
export class WeeklyReportsModule {}
