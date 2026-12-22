import { Injectable } from '@nestjs/common';
import { Prisma, WeeklyStoreReport } from '../../generated/prisma/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';

interface CreateReportData {
  posConfigId: number;
  weekEnd: string;
  content: Prisma.InputJsonValue;
  sections: string[];
  checklist: Prisma.InputJsonValue;
  email: string;
}

/** Lo opcional de un guardado: solo cambia lo que viene. */
interface DraftExtras {
  sections?: string[];
  checklist?: Prisma.InputJsonValue;
}

interface PublishData {
  publishedContent: Prisma.InputJsonValue;
  /** No viene en "Todas las tiendas": cada tienda guarda los suyos. */
  publishedKpis?: Prisma.InputJsonValue;
  publishedSections: string[];
  publishedChecklist: Prisma.InputJsonValue;
  publishedVersion: number;
  publishedByEmail: string;
}

// Único acceso a datos permitido a weekly_store_reports (ver CLAUDE.md, Repository Pattern).
@Injectable()
export class WeeklyReportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<WeeklyStoreReport | null> {
    return this.prisma.weeklyStoreReport.findUnique({ where: { id } });
  }

  findByStoreWeek(posConfigId: number, weekEnd: string): Promise<WeeklyStoreReport | null> {
    return this.prisma.weeklyStoreReport.findUnique({ where: { posConfigId_weekEnd: { posConfigId, weekEnd } } });
  }

  /** Estado de todas las tiendas en una semana (sin el contenido, que puede pesar). */
  findWeek(weekEnd: string) {
    return this.prisma.weeklyStoreReport.findMany({
      where: { weekEnd },
      select: { id: true, posConfigId: true, weekEnd: true, version: true, publishedVersion: true, publishedAt: true, updatedAt: true, updatedByEmail: true },
    });
  }

  create(data: CreateReportData): Promise<WeeklyStoreReport> {
    return this.prisma.weeklyStoreReport.create({
      data: {
        posConfigId: data.posConfigId,
        weekEnd: data.weekEnd,
        content: data.content,
        sections: data.sections,
        checklist: data.checklist,
        createdByEmail: data.email,
        updatedByEmail: data.email,
      },
    });
  }

  /**
   * Guarda el borrador solo si nadie lo cambió desde `expectedVersion`
   * (bloqueo optimista). Devuelve false si otro admin guardó antes. Las
   * secciones y el checklist solo cambian si vienen.
   */
  async updateContent(id: string, expectedVersion: number, content: Prisma.InputJsonValue, extras: DraftExtras, email: string): Promise<boolean> {
    const result = await this.prisma.weeklyStoreReport.updateMany({
      where: { id, version: expectedVersion },
      data: {
        content,
        ...(extras.sections ? { sections: extras.sections } : {}),
        ...(extras.checklist !== undefined ? { checklist: extras.checklist } : {}),
        version: { increment: 1 },
        updatedByEmail: email,
      },
    });
    return result.count > 0;
  }

  /** Publica la versión `expectedVersion` del borrador; false si ya cambió. */
  async publish(id: string, expectedVersion: number, data: PublishData): Promise<boolean> {
    const result = await this.prisma.weeklyStoreReport.updateMany({
      where: { id, version: expectedVersion },
      data: { ...data, publishedAt: new Date() },
    });
    return result.count > 0;
  }

  unpublish(id: string): Promise<WeeklyStoreReport> {
    return this.prisma.weeklyStoreReport.update({
      where: { id },
      data: {
        publishedContent: null,
        publishedKpis: null,
        publishedSections: null,
        publishedChecklist: null,
        publishedVersion: null,
        publishedAt: null,
        publishedByEmail: null,
      },
    });
  }

  /** Semanas de una tienda (para el historial de la pizarra), la más reciente primero o al revés. */
  async listForStore(posConfigId: number, page: number, limit: number, order: Prisma.SortOrder) {
    const where = { posConfigId };
    const [items, total] = await Promise.all([
      this.prisma.weeklyStoreReport.findMany({
        where,
        orderBy: { weekEnd: order },
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, posConfigId: true, weekEnd: true, version: true, publishedVersion: true, publishedAt: true, updatedAt: true, updatedByEmail: true, publishedChecklist: true },
      }),
      this.prisma.weeklyStoreReport.count({ where }),
    ]);
    return { items, total };
  }

  /** Solo informes PUBLICADOS de una tienda (lo que ve el Vendedor). */
  async listPublishedForStore(posConfigId: number, page: number, limit: number, order: Prisma.SortOrder) {
    const where = { posConfigId, publishedAt: { not: null } };
    const [items, total] = await Promise.all([
      this.prisma.weeklyStoreReport.findMany({
        where,
        orderBy: { weekEnd: order },
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, posConfigId: true, weekEnd: true, publishedAt: true },
      }),
      this.prisma.weeklyStoreReport.count({ where }),
    ]);
    return { items, total };
  }

  /** Informes publicados de la tienda desde `since`, el más reciente primero (para la campana de notificaciones). */
  findPublishedSince(posConfigId: number, since: Date, take: number) {
    return this.prisma.weeklyStoreReport.findMany({
      where: { posConfigId, publishedAt: { gte: since } },
      orderBy: { publishedAt: 'desc' },
      take,
      select: { id: true, weekEnd: true, publishedAt: true },
    });
  }
}
