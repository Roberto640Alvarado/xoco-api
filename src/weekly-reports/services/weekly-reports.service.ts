import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, WeeklyChecklistCheck, WeeklyStoreReport } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import {
  ChecklistCheckDoc,
  PublishedChecklistItemDoc,
  StorePublishResultDoc,
  PaginatedDoc,
  PublishedWeeklyReportDoc,
  PublishedWeeklyReportItemDoc,
  WeeklyReportBoardDoc,
  WeeklyReportHistoryItemDoc,
  WeeklyReportSummaryDoc,
} from '../doc/weekly-report.doc.js';
import type { WeeklyReportKpisDoc } from '../doc/weekly-report-kpis.doc.js';
import { SaveWeeklyReportDto } from '../dto/save-weekly-report.dto.js';
import { FindWeeklyReportsQueryDto } from '../dto/find-weekly-reports-query.dto.js';
import { ALL_WEEKLY_REPORT_SECTIONS, normalizeSections } from '../enums/weekly-report-section.enum.js';
import { WeeklyReportSort, WeeklyReportStatus } from '../enums/weekly-report-status.enum.js';
import { WeeklyChecklistChecksRepository } from '../repositories/weekly-checklist-checks.repository.js';
import { WeeklyReportsRepository } from '../repositories/weekly-reports.repository.js';
import type { ReportDocument } from '../types/report-content.types.js';
import { ReportContentError, emptyReportContent, sanitizeReportContent } from '../utils/report-content.util.js';
import { normalizeChecklist } from '../utils/report-checklist.util.js';
import { weekStartOf } from '../utils/report-week.util.js';
import { WeeklyReportAccessService } from './weekly-report-access.service.js';
import { WeeklyReportKpisService } from './weekly-report-kpis.service.js';

/** "Todas las tiendas": un solo borrador que al publicarse se manda a cada tienda con sus propios números. */
export const ALL_STORES_ID = 0;
export const ALL_STORES_NAME = 'Todas las tiendas';

const CONFLICT_MESSAGE = 'Otro usuario guardó cambios en este informe mientras lo editabas. Recarga para ver la última versión.';
/** Cuántos días de informes publicados se ven en la campana de la tienda, y cuántos como máximo. */
const NOTIFY_DAYS = 45;
const NOTIFY_MAX = 8;
/** Tareas cumplidas que ven Admin/Finanzas en la campana (días y máximo). */
const CHECKS_NOTIFY_DAYS = 45;
const CHECKS_NOTIFY_MAX = 25;

/** Tarea cumplida por una tienda, para la campana de Admin/Finanzas. */
export interface ChecklistDoneNotice {
  id: string;
  posConfigId: number;
  storeName: string;
  weekStart: string;
  weekEnd: string;
  itemTitle: string;
  itemDescription: string | null;
  doneAt: Date;
  doneByEmail: string;
}

function toCheckDoc(check: WeeklyChecklistCheck): ChecklistCheckDoc {
  return { itemId: check.itemId, doneAt: check.doneAt, doneByEmail: check.doneByEmail };
}

type ReportVersionInfo = Pick<WeeklyStoreReport, 'version' | 'publishedVersion'>;

export function reportStatus(report: ReportVersionInfo | null): WeeklyReportStatus {
  if (!report) return WeeklyReportStatus.SIN_EMPEZAR;
  if (report.publishedVersion === null || report.publishedVersion === undefined) return WeeklyReportStatus.BORRADOR;
  return report.publishedVersion === report.version ? WeeklyReportStatus.PUBLICADO : WeeklyReportStatus.CAMBIOS_SIN_PUBLICAR;
}

function isObjectId(id: string): boolean {
  return /^[a-f0-9]{24}$/i.test(id);
}

function paginate<T>(items: T[], total: number, page: number, limit: number): PaginatedDoc<T> {
  return { items, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
}

function sortOrder(sort: WeeklyReportSort): Prisma.SortOrder {
  return sort === WeeklyReportSort.OLDEST ? 'asc' : 'desc';
}

type SummarySource = Pick<WeeklyStoreReport, 'id' | 'posConfigId' | 'weekEnd' | 'version' | 'publishedVersion' | 'publishedAt' | 'updatedAt' | 'updatedByEmail'>;

function toSummary(report: SummarySource, storeName: string): WeeklyReportSummaryDoc {
  return {
    id: report.id,
    posConfigId: report.posConfigId,
    storeName,
    weekStart: weekStartOf(report.weekEnd),
    weekEnd: report.weekEnd,
    status: reportStatus(report),
    version: report.version,
    publishedAt: report.publishedAt,
    updatedAt: report.updatedAt,
    updatedByEmail: report.updatedByEmail,
  };
}

// Informe semanal por tienda: la Pizarra (borrador que arman Admin/Finanzas)
// y lo publicado que recibe cada tienda. La regla de aislamiento por tienda
// del Vendedor se aplica aquí, en el servidor: siempre su user.posConfigId.
@Injectable()
export class WeeklyReportsService {
  constructor(
    private readonly repository: WeeklyReportsRepository,
    private readonly kpisService: WeeklyReportKpisService,
    private readonly accessService: WeeklyReportAccessService,
    private readonly checks: WeeklyChecklistChecksRepository,
  ) {}

  private sanitize(content: unknown): ReportDocument {
    try {
      return sanitizeReportContent(content);
    } catch (error) {
      if (error instanceof ReportContentError) throw new BadRequestException(error.message);
      throw error;
    }
  }

  private toBoard(report: WeeklyStoreReport | null, posConfigId: number, weekEnd: string, storeName: string, checks: WeeklyChecklistCheck[] = []): WeeklyReportBoardDoc {
    if (!report) {
      return {
        id: null,
        posConfigId,
        storeName,
        weekStart: weekStartOf(weekEnd),
        weekEnd,
        status: WeeklyReportStatus.SIN_EMPEZAR,
        version: 0,
        publishedAt: null,
        updatedAt: null,
        updatedByEmail: null,
        publishedByEmail: null,
        content: emptyReportContent(),
        sections: [...ALL_WEEKLY_REPORT_SECTIONS],
        checklist: [],
        checklistChecks: [],
      };
    }
    return {
      ...toSummary(report, storeName),
      content: report.content as unknown as ReportDocument,
      sections: normalizeSections(report.sections),
      checklist: normalizeChecklist(report.checklist),
      checklistChecks: checks.map(toCheckDoc),
      publishedByEmail: report.publishedByEmail,
    };
  }

  /** Lo cumplido del checklist, solo si el informe de una tienda está publicado. */
  private checksFor(report: WeeklyStoreReport | null): Promise<WeeklyChecklistCheck[]> {
    if (!report || !report.publishedAt || report.posConfigId === ALL_STORES_ID) return Promise.resolve([]);
    return this.checks.findByReport(report.id);
  }

  private async boardWithChecks(report: WeeklyStoreReport, storeName: string): Promise<WeeklyReportBoardDoc> {
    return this.toBoard(report, report.posConfigId, report.weekEnd, storeName, await this.checksFor(report));
  }

  private async findOrThrow(id: string): Promise<WeeklyStoreReport> {
    const report = isObjectId(id) ? await this.repository.findById(id) : null;
    if (!report) throw new NotFoundException('Ese informe no existe.');
    return report;
  }

  /** Nombre de la tienda (404 si no existe), o "Todas las tiendas" para el id 0. */
  private boardStoreName(posConfigId: number): Promise<string> {
    return posConfigId === ALL_STORES_ID ? Promise.resolve(ALL_STORES_NAME) : this.kpisService.storeName(posConfigId);
  }

  // ---------- Pizarra (Super admin / Finanzas) ----------

  async getBoard(posConfigId: number, weekEnd: string): Promise<WeeklyReportBoardDoc> {
    const [storeName, report] = await Promise.all([this.boardStoreName(posConfigId), this.repository.findByStoreWeek(posConfigId, weekEnd)]);
    return this.toBoard(report, posConfigId, weekEnd, storeName, await this.checksFor(report));
  }

  async save(dto: SaveWeeklyReportDto, email: string): Promise<WeeklyReportBoardDoc> {
    const content = this.sanitize(dto.content) as unknown as Prisma.InputJsonValue;
    const checklist = dto.checklist ? (normalizeChecklist(dto.checklist) as unknown as Prisma.InputJsonValue) : undefined;
    const storeName = await this.boardStoreName(dto.posConfigId);
    const existing = await this.repository.findByStoreWeek(dto.posConfigId, dto.weekEnd);

    if (!existing) {
      if (dto.version !== 0) throw new ConflictException(CONFLICT_MESSAGE);
      try {
        const sections = dto.sections ? normalizeSections(dto.sections) : [...ALL_WEEKLY_REPORT_SECTIONS];
        const created = await this.repository.create({ posConfigId: dto.posConfigId, weekEnd: dto.weekEnd, content, sections, checklist: checklist ?? [], email });
        return this.toBoard(created, dto.posConfigId, dto.weekEnd, storeName);
      } catch (error) {
        // Dos admins empezaron el mismo informe al mismo tiempo (índice único).
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException(CONFLICT_MESSAGE);
        throw error;
      }
    }

    // Versión 0 = "lo abrí vacío", pero otro usuario ya lo había empezado.
    if (dto.version === 0) throw new ConflictException(CONFLICT_MESSAGE);
    const sections = dto.sections ? normalizeSections(dto.sections) : undefined;
    const saved = await this.repository.updateContent(existing.id, dto.version, content, { sections, checklist }, email);
    if (!saved) throw new ConflictException(CONFLICT_MESSAGE);
    const updated = await this.findOrThrow(existing.id);
    return this.boardWithChecks(updated, storeName);
  }

  async publish(id: string, version: number, email: string): Promise<WeeklyReportBoardDoc> {
    const report = await this.findOrThrow(id);
    if (report.version !== version) throw new ConflictException(CONFLICT_MESSAGE);
    if (report.posConfigId === ALL_STORES_ID) return this.publishToAllStores(report, email);
    // Los KPIs se congelan tal como están al publicar.
    const kpis = await this.kpisService.compute(report.posConfigId, report.weekEnd);
    const published = await this.repository.publish(id, version, {
      publishedContent: report.content as Prisma.InputJsonValue,
      publishedKpis: kpis as unknown as Prisma.InputJsonValue,
      publishedSections: normalizeSections(report.sections),
      // Las tareas sin título (a medio escribir) no se publican.
      publishedChecklist: normalizeChecklist(report.checklist, true) as unknown as Prisma.InputJsonValue,
      publishedVersion: version,
      publishedByEmail: email,
    });
    if (!published) throw new ConflictException(CONFLICT_MESSAGE);
    const updated = await this.findOrThrow(id);
    return this.boardWithChecks(updated, kpis.storeName);
  }

  /**
   * Publica "Todas las tiendas": copia el texto y las secciones al informe de
   * cada tienda activa (reemplaza lo que tuviera esa semana) y lo publica con
   * los números de esa tienda. Va tienda por tienda y sigue aunque una falle;
   * la respuesta dice cómo le fue a cada una. Si ninguna se pudo publicar,
   * el borrador de "Todas" queda sin publicar.
   */
  private async publishToAllStores(report: WeeklyStoreReport, email: string): Promise<WeeklyReportBoardDoc> {
    const content = report.content as Prisma.InputJsonValue;
    const sections = normalizeSections(report.sections);
    const checklist = normalizeChecklist(report.checklist) as unknown as Prisma.InputJsonValue;
    const publishedChecklist = normalizeChecklist(report.checklist, true) as unknown as Prisma.InputJsonValue;
    const stores = await this.kpisService.stores();
    const storeResults: StorePublishResultDoc[] = [];

    for (const store of stores) {
      try {
        const existing = await this.repository.findByStoreWeek(store.id, report.weekEnd);
        let target: WeeklyStoreReport;
        if (!existing) {
          target = await this.repository.create({ posConfigId: store.id, weekEnd: report.weekEnd, content, sections, checklist, email });
        } else {
          if (!(await this.repository.updateContent(existing.id, existing.version, content, { sections, checklist }, email))) throw new ConflictException(CONFLICT_MESSAGE);
          target = await this.findOrThrow(existing.id);
        }
        const kpis = await this.kpisService.compute(store.id, report.weekEnd);
        const published = await this.repository.publish(target.id, target.version, {
          publishedContent: content,
          publishedKpis: kpis as unknown as Prisma.InputJsonValue,
          publishedSections: sections,
          publishedChecklist,
          publishedVersion: target.version,
          publishedByEmail: email,
        });
        if (!published) throw new ConflictException(CONFLICT_MESSAGE);
        storeResults.push({ posConfigId: store.id, storeName: store.name, ok: true });
      } catch (error) {
        storeResults.push({ posConfigId: store.id, storeName: store.name, ok: false, message: error instanceof Error ? error.message : 'No se pudo publicar.' });
      }
    }

    if (storeResults.some((result) => result.ok)) {
      await this.repository.publish(report.id, report.version, {
        publishedContent: content,
        publishedSections: sections,
        publishedChecklist,
        publishedVersion: report.version,
        publishedByEmail: email,
      });
    }
    const updated = await this.findOrThrow(report.id);
    return { ...this.toBoard(updated, ALL_STORES_ID, updated.weekEnd, ALL_STORES_NAME), storeResults };
  }

  /** Retira "Todas las tiendas": quita la publicación de cada tienda en esa semana (los borradores se quedan). */
  private async unpublishAllStores(report: WeeklyStoreReport): Promise<WeeklyReportBoardDoc> {
    const [stores, week] = await Promise.all([this.kpisService.stores(), this.repository.findWeek(report.weekEnd)]);
    const storeResults: StorePublishResultDoc[] = [];
    for (const row of week) {
      if (row.posConfigId === ALL_STORES_ID || !row.publishedAt) continue;
      const storeName = stores.find((store) => store.id === row.posConfigId)?.name ?? `Tienda ${row.posConfigId}`;
      try {
        await this.repository.unpublish(row.id);
        storeResults.push({ posConfigId: row.posConfigId, storeName, ok: true });
      } catch (error) {
        storeResults.push({ posConfigId: row.posConfigId, storeName, ok: false, message: error instanceof Error ? error.message : 'No se pudo retirar.' });
      }
    }
    const updated = report.publishedAt ? await this.repository.unpublish(report.id) : report;
    return { ...this.toBoard(updated, ALL_STORES_ID, updated.weekEnd, ALL_STORES_NAME), storeResults };
  }

  async unpublish(id: string): Promise<WeeklyReportBoardDoc> {
    const report = await this.findOrThrow(id);
    if (report.posConfigId === ALL_STORES_ID) return this.unpublishAllStores(report);
    if (!report.publishedAt) throw new BadRequestException('Este informe no está publicado.');
    const updated = await this.repository.unpublish(id);
    const storeName = await this.kpisService.storeName(updated.posConfigId);
    return this.toBoard(updated, updated.posConfigId, updated.weekEnd, storeName);
  }

  /** Nombre de una tienda activa (404 si no existe): lo usa Xoco IA desde la pizarra. */
  storeName(posConfigId: number): Promise<string> {
    return this.kpisService.storeName(posConfigId);
  }

  /** KPIs en vivo de una tienda y semana (encabezado de la pizarra). */
  kpis(posConfigId: number, weekEnd: string): Promise<WeeklyReportKpisDoc> {
    return this.kpisService.compute(posConfigId, weekEnd);
  }

  /** Estado del informe de cada tienda activa en una semana (selector de la pizarra). */
  async weekOverview(weekEnd: string): Promise<WeeklyReportSummaryDoc[]> {
    const [stores, reports] = await Promise.all([this.kpisService.stores(), this.repository.findWeek(weekEnd)]);
    return stores.map((store) => {
      const report = reports.find((item) => item.posConfigId === store.id);
      if (report) return toSummary(report, store.name);
      return {
        id: null,
        posConfigId: store.id,
        storeName: store.name,
        weekStart: weekStartOf(weekEnd),
        weekEnd,
        status: WeeklyReportStatus.SIN_EMPEZAR,
        version: 0,
        publishedAt: null,
        updatedAt: null,
        updatedByEmail: null,
      };
    });
  }

  /** Semanas guardadas de una tienda (historial de la pizarra). */
  async storeHistory(posConfigId: number, query: FindWeeklyReportsQueryDto): Promise<PaginatedDoc<WeeklyReportHistoryItemDoc>> {
    const [storeName, { items, total }] = await Promise.all([
      this.kpisService.storeName(posConfigId),
      this.repository.listForStore(posConfigId, query.page, query.limit, sortOrder(query.sort)),
    ]);
    const checks = await this.checks.findItemIdsByReports(items.map((item) => item.id));
    const doneByReport = new Map<string, Set<string>>();
    for (const check of checks) {
      const done = doneByReport.get(check.reportId) ?? new Set<string>();
      done.add(check.itemId);
      doneByReport.set(check.reportId, done);
    }
    return paginate(
      items.map((item) => {
        // Solo cuentan las tareas que siguen en lo publicado (una marcada y luego quitada no suma).
        const published = normalizeChecklist(item.publishedChecklist, true);
        const done = doneByReport.get(item.id);
        const tasks = published.length > 0 ? { total: published.length, done: published.filter((task) => done?.has(task.id)).length } : null;
        return { ...toSummary(item, storeName), tasks };
      }),
      total,
      query.page,
      query.limit,
    );
  }

  // ---------- Informe semanal (Vendedor) ----------

  async listMine(user: AuthenticatedUser, query: FindWeeklyReportsQueryDto): Promise<PaginatedDoc<PublishedWeeklyReportItemDoc>> {
    if (!user.posConfigId) return paginate([], 0, query.page, query.limit);
    await this.accessService.assertVisibleFor(user);
    const { items, total } = await this.repository.listPublishedForStore(user.posConfigId, query.page, query.limit, sortOrder(query.sort));
    return paginate(
      items.map((item) => ({ id: item.id, weekStart: weekStartOf(item.weekEnd), weekEnd: item.weekEnd, publishedAt: item.publishedAt as Date })),
      total,
      query.page,
      query.limit,
    );
  }

  async getMine(user: AuthenticatedUser, id: string): Promise<PublishedWeeklyReportDoc> {
    const report = isObjectId(id) ? await this.repository.findById(id) : null;
    // Otra tienda o sin publicar: 404 igual, sin revelar que existe.
    if (!report || !user.posConfigId || report.posConfigId !== user.posConfigId || !report.publishedAt || !report.publishedContent) {
      throw new NotFoundException('Ese informe no existe o todavía no se publicó.');
    }
    await this.accessService.assertVisibleFor(user);
    const kpis = (report.publishedKpis as unknown as WeeklyReportKpisDoc | null) ?? null;
    return {
      id: report.id,
      posConfigId: report.posConfigId,
      storeName: kpis?.storeName ?? (await this.kpisService.storeName(report.posConfigId).catch(() => `Tienda ${report.posConfigId}`)),
      weekStart: weekStartOf(report.weekEnd),
      weekEnd: report.weekEnd,
      publishedAt: report.publishedAt,
      content: report.publishedContent as unknown as ReportDocument,
      kpis,
      sections: normalizeSections(report.publishedSections),
      checklist: this.publishedChecklist(report, await this.checks.findByReport(report.id)),
    };
  }

  /** El checklist publicado con lo que la tienda ya cumplió. */
  private publishedChecklist(report: WeeklyStoreReport, checks: WeeklyChecklistCheck[]): PublishedChecklistItemDoc[] {
    const byItem = new Map(checks.map((check) => [check.itemId, check]));
    return normalizeChecklist(report.publishedChecklist, true).map((item) => {
      const check = byItem.get(item.id);
      return { ...item, done: Boolean(check), doneAt: check?.doneAt ?? null, doneByEmail: check?.doneByEmail ?? null };
    });
  }

  /**
   * La tienda marca (o desmarca) una tarea del checklist de su informe
   * publicado. Al marcarla, Admin y Finanzas la ven en su campana con el
   * detalle de la tarea. Solo su propia tienda y solo tareas publicadas.
   */
  async setMineCheck(user: AuthenticatedUser, id: string, itemId: string, done: boolean): Promise<PublishedWeeklyReportDoc> {
    const report = isObjectId(id) ? await this.repository.findById(id) : null;
    if (!report || !user.posConfigId || report.posConfigId !== user.posConfigId || !report.publishedAt || !report.publishedContent) {
      throw new NotFoundException('Ese informe no existe o todavía no se publicó.');
    }
    await this.accessService.assertVisibleFor(user);
    const item = normalizeChecklist(report.publishedChecklist, true).find((entry) => entry.id === itemId);
    if (!item) throw new NotFoundException('Esa tarea ya no está en el checklist. Recarga el informe.');
    if (done) {
      await this.checks.mark({
        reportId: report.id,
        posConfigId: report.posConfigId,
        weekEnd: report.weekEnd,
        itemId: item.id,
        itemTitle: item.title,
        itemDescription: item.description || null,
        doneByEmail: user.email,
      });
    } else {
      await this.checks.unmark(report.id, item.id);
    }
    return this.getMine(user, id);
  }

  /**
   * Para la campana de Admin/Finanzas: tareas del checklist que las tiendas
   * marcaron como cumplidas en los últimos días, la más reciente primero.
   */
  async recentChecksForNotification(user: AuthenticatedUser): Promise<ChecklistDoneNotice[]> {
    if (user.role !== Role.SUPER_ADMIN && user.role !== Role.FINANZAS) return [];
    const since = new Date(Date.now() - CHECKS_NOTIFY_DAYS * 24 * 60 * 60 * 1000);
    const checks = await this.checks.findDoneSince(since, CHECKS_NOTIFY_MAX);
    if (checks.length === 0) return [];
    const stores = await this.kpisService.stores().catch(() => []);
    const names = new Map(stores.map((store) => [store.id, store.name]));
    return checks.map((check) => ({
      id: check.id,
      posConfigId: check.posConfigId,
      storeName: names.get(check.posConfigId) ?? `Tienda ${check.posConfigId}`,
      weekStart: weekStartOf(check.weekEnd),
      weekEnd: check.weekEnd,
      itemTitle: check.itemTitle,
      itemDescription: check.itemDescription,
      doneAt: check.doneAt,
      doneByEmail: check.doneByEmail,
    }));
  }

  /**
   * Para la campana: informes publicados a la tienda del Vendedor en los
   * últimos días (el más reciente primero). Cada publicación es un aviso, así
   * que si se vuelve a publicar con cambios la tienda recibe uno nuevo.
   */
  async recentForNotification(user: AuthenticatedUser): Promise<{ id: string; weekStart: string; weekEnd: string; publishedAt: Date }[]> {
    if (user.role !== Role.VENDEDOR || !user.posConfigId) return [];
    // Tienda oculta: sin avisos en la campana aunque haya algo publicado.
    if (!(await this.accessService.isVisibleFor(user))) return [];
    const since = new Date(Date.now() - NOTIFY_DAYS * 24 * 60 * 60 * 1000);
    const reports = await this.repository.findPublishedSince(user.posConfigId, since, NOTIFY_MAX);
    return reports
      .filter((report): report is typeof report & { publishedAt: Date } => report.publishedAt !== null)
      .map((report) => ({ id: report.id, weekStart: weekStartOf(report.weekEnd), weekEnd: report.weekEnd, publishedAt: report.publishedAt }));
  }
}
