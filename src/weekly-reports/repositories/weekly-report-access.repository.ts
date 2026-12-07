import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

// Único acceso a datos de la colección store_weekly_report_access — el resto
// de la app pasa siempre por WeeklyReportAccessService (ver CLAUDE.md,
// Repository Pattern).
@Injectable()
export class WeeklyReportAccessRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findEnabledPosConfigIds(): Promise<number[]> {
    const rows = await this.prisma.storeWeeklyReportAccess.findMany({ where: { enabled: true }, select: { posConfigId: true } });
    return rows.map((row) => row.posConfigId);
  }

  async isEnabled(posConfigId: number): Promise<boolean> {
    const row = await this.prisma.storeWeeklyReportAccess.findUnique({ where: { posConfigId } });
    return row?.enabled === true;
  }

  async upsertMany(posConfigIds: number[], enabled: boolean, updatedByEmail: string): Promise<void> {
    await Promise.all(
      posConfigIds.map((posConfigId) =>
        this.prisma.storeWeeklyReportAccess.upsert({
          where: { posConfigId },
          create: { posConfigId, enabled, updatedByEmail },
          update: { enabled, updatedByEmail },
        }),
      ),
    );
  }
}
