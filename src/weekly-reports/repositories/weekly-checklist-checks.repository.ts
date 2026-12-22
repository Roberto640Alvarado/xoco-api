import { Injectable } from '@nestjs/common';
import { WeeklyChecklistCheck } from '../../generated/prisma/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';

interface MarkCheckData {
  reportId: string;
  posConfigId: number;
  weekEnd: string;
  itemId: string;
  itemTitle: string;
  itemDescription: string | null;
  doneByEmail: string;
}

// Único acceso a datos permitido a weekly_checklist_checks (ver CLAUDE.md, Repository Pattern).
@Injectable()
export class WeeklyChecklistChecksRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByReport(reportId: string): Promise<WeeklyChecklistCheck[]> {
    return this.prisma.weeklyChecklistCheck.findMany({ where: { reportId }, orderBy: { doneAt: 'asc' } });
  }

  /** Marca la tarea como cumplida; si ya lo estaba, deja la fecha y el usuario de la primera vez. */
  mark(data: MarkCheckData): Promise<WeeklyChecklistCheck> {
    return this.prisma.weeklyChecklistCheck.upsert({
      where: { reportId_itemId: { reportId: data.reportId, itemId: data.itemId } },
      create: data,
      update: {},
    });
  }

  async unmark(reportId: string, itemId: string): Promise<void> {
    await this.prisma.weeklyChecklistCheck.deleteMany({ where: { reportId, itemId } });
  }

  /** Tareas cumplidas de varios informes (solo informe y tarea), para contar el avance en el historial. */
  findItemIdsByReports(reportIds: string[]): Promise<Pick<WeeklyChecklistCheck, 'reportId' | 'itemId'>[]> {
    if (reportIds.length === 0) return Promise.resolve([]);
    return this.prisma.weeklyChecklistCheck.findMany({ where: { reportId: { in: reportIds } }, select: { reportId: true, itemId: true } });
  }

  /** Lo cumplido desde `since`, lo más reciente primero (para la campana de Admin/Finanzas). */
  findDoneSince(since: Date, take: number): Promise<WeeklyChecklistCheck[]> {
    return this.prisma.weeklyChecklistCheck.findMany({ where: { doneAt: { gte: since } }, orderBy: { doneAt: 'desc' }, take });
  }
}
