import { ForbiddenException, Injectable } from '@nestjs/common';
import { Role } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import type { WeeklyReportAccessDoc } from '../doc/weekly-report-access.doc.js';
import { WeeklyReportAccessRepository } from '../repositories/weekly-report-access.repository.js';

export const WEEKLY_REPORT_HIDDEN_MESSAGE = 'El informe semanal todavía no está habilitado para tu tienda.';

// Qué tiendas ven el Informe semanal. Solo limita al Vendedor: Admin y
// Finanzas arman y publican en la Pizarra siempre, esté o no habilitada la
// tienda (así pueden dejarlo listo antes de mostrarlo).
@Injectable()
export class WeeklyReportAccessService {
  constructor(private readonly repository: WeeklyReportAccessRepository) {}

  async findAccess(): Promise<WeeklyReportAccessDoc> {
    return { enabledPosConfigIds: await this.repository.findEnabledPosConfigIds() };
  }

  async setEnabled(posConfigIds: number[], enabled: boolean, updatedByEmail: string): Promise<WeeklyReportAccessDoc> {
    await this.repository.upsertMany([...new Set(posConfigIds)], enabled, updatedByEmail);
    return this.findAccess();
  }

  /** ¿Este usuario ve el informe de su tienda? Admin/Finanzas siempre. */
  async isVisibleFor(user: AuthenticatedUser): Promise<boolean> {
    if (user.role !== Role.VENDEDOR) return true;
    if (user.posConfigId == null) return false;
    return this.repository.isEnabled(user.posConfigId);
  }

  async assertVisibleFor(user: AuthenticatedUser): Promise<void> {
    if (!(await this.isVisibleFor(user))) throw new ForbiddenException(WEEKLY_REPORT_HIDDEN_MESSAGE);
  }
}
