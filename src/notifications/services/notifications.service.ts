import { Injectable } from '@nestjs/common';
import { InventoryMovementStatus, InventoryMovementType, Role, StockRequestStatus } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { OdooService } from '../../odoo/services/odoo.service.js';
import { InventoryMovementsService } from '../../inventory/services/inventory-movements.service.js';
import { StockRequestsService } from '../../stock-requests/services/stock-requests.service.js';
import { WeeklyReportsService } from '../../weekly-reports/services/weekly-reports.service.js';
import { PermissionsService } from '../../permissions/services/permissions.service.js';
import { StoreChecklistsService } from '../../store-checklists/services/store-checklists.service.js';
import { CHECKLIST_LEVEL_LABEL, CHECKLIST_LEVEL_SLUG, CHECKLIST_REMINDER_MINUTES } from '../../store-checklists/constants/store-checklist.const.js';
import { formatStoreTime, storeDateTime } from '../../store-checklists/utils/store-checklist-time.util.js';
import { NotificationReadsRepository } from '../repositories/notification-reads.repository.js';

export type NotificationTone = 'info' | 'warning' | 'success' | 'danger';

export interface NotificationDoc {
  /** Lleva la versión del evento: si cambia (ej. se vuelve a publicar), es otra notificación sin leer. */
  id: string;
  kind: 'request' | 'movement' | 'report' | 'checklist' | 'chequeo';
  tone: NotificationTone;
  title: string;
  description: string;
  /** Comentario que escribió quien lo reportó (se muestra aparte, en su recuadro). */
  note?: string | null;
  /** Cuándo pasó (para ordenar y mostrar "hace 5 min"). */
  at: Date;
  /** Pantalla donde se atiende. */
  href: string;
  /** Ya la abrió este usuario. */
  read: boolean;
}

export interface NotificationsDoc {
  items: NotificationDoc[];
  total: number;
  /** Cuántas no ha leído (el globo de la campana). */
  unread: number;
}

type NewNotification = Omit<NotificationDoc, 'read'>;

/** Lo leído hace más de esto se borra: esas notificaciones ya no aparecen. */
const READ_RETENTION_DAYS = 90;

const TYPE_LABEL: Record<InventoryMovementType, string> = {
  ENTRADA: 'Entrada',
  MERMA: 'Merma',
  REGALIA: 'Regalía',
  DEGUSTACION: 'Degustación',
  TRASLADO: 'Traslado',
};

const REQUESTS_HREF = '/dashboard/inventario/solicitudes';
const MOVEMENTS_HREF = '/dashboard/inventario/movimientos';
const WEEKLY_REPORT_HREF = '/dashboard/informe-semanal';
const BOARD_HREF = '/dashboard/pizarra-semanal';
const BOARD_MODULE = 'dashboard.pizarra-semanal';
const CHECKLISTS_HREF = '/dashboard/listas-chequeo';
const CHECKLISTS_MODULE = 'dashboard.listas-chequeo';
const MAX = 50;

const code = (number: number) => `SOL-${String(number).padStart(4, '0')}`;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "2026-11-28" -> "28 nov". */
const dayMonth = (date: string) => `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const qty = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2));

// Campana de notificaciones del panel: junta, según el rol, las solicitudes
// de stock, los movimientos de inventario que piden atención y los informes
// semanales publicados a la tienda, con un texto listo para mostrar, y dice
// cuáles ya leyó el usuario (notification_reads).
@Injectable()
export class NotificationsService {
  constructor(
    private readonly requests: StockRequestsService,
    private readonly movements: InventoryMovementsService,
    private readonly odooService: OdooService,
    private readonly weeklyReports: WeeklyReportsService,
    private readonly reads: NotificationReadsRepository,
    private readonly permissions: PermissionsService,
    private readonly storeChecklists: StoreChecklistsService,
  ) {}

  async find(user: AuthenticatedUser, sinceMovements?: Date): Promise<NotificationsDoc> {
    const items = await this.build(user, sinceMovements);
    const readIds = await this.reads.findReadIds(user.id, items.map((item) => item.id));
    const withRead = items.map((item) => ({ ...item, read: readIds.has(item.id) }));
    return { items: withRead, total: withRead.length, unread: withRead.filter((item) => !item.read).length };
  }

  /** Marca como leídas las que el usuario abrió. */
  async markRead(user: AuthenticatedUser, ids: string[]): Promise<void> {
    await this.reads.markRead(user.id, ids);
  }

  /** "Marcar todo como leído": todas las que hoy le salen al usuario. */
  async markAllRead(user: AuthenticatedUser, sinceMovements?: Date): Promise<NotificationsDoc> {
    const items = await this.build(user, sinceMovements);
    await this.reads.markRead(user.id, items.map((item) => item.id));
    await this.reads.deleteOlderThan(user.id, new Date(Date.now() - READ_RETENTION_DAYS * 24 * 60 * 60 * 1000));
    return this.find(user, sinceMovements);
  }

  private async build(user: AuthenticatedUser, sinceMovements?: Date): Promise<NewNotification[]> {
    const [requests, movements, weeklyReports, checklistDone, storeChecklists] = await Promise.all([
      this.requests.findNotificationItems(user),
      this.movements.findNotificationItems(user, sinceMovements),
      this.weeklyReports.recentForNotification(user),
      this.checklistNotices(user),
      this.storeChecklistNotices(user),
    ]);
    const storeNames = movements.length ? await this.storeNames() : new Map<number, string>();
    const items: NewNotification[] = [];

    for (const request of requests) {
      const products = request.lines.filter((line) => !line.addedByPlant).length;
      const productsText = `${products} producto${products === 1 ? '' : 's'}`;
      if (user.role === Role.PLANTA) {
        const toAnswer = request.status === StockRequestStatus.SOLICITADA;
        items.push({
          id: `request-${request.id}-${request.status}-${request.updatedAt.getTime()}`,
          kind: 'request',
          tone: toAnswer ? 'warning' : 'info',
          title: toAnswer ? `Nueva solicitud de ${request.storeName}` : `Lista para despachar: ${code(request.number)}`,
          description: toAnswer ? `${code(request.number)} · ${productsText} · por responder` : `${request.storeName} · ${productsText} · en preparación`,
          at: request.updatedAt,
          href: REQUESTS_HREF,
        });
        continue;
      }
      // Vendedor
      if (request.status === StockRequestStatus.EN_CAMINO && request.posConfigId === user.posConfigId) {
        items.push({
          id: `request-${request.id}-${request.status}-${request.updatedAt.getTime()}`,
          kind: 'request',
          tone: 'info',
          title: `Tu pedido ${code(request.number)} va en camino`,
          description: `Desde ${request.sourceName}. Confirma lo que llegó.`,
          at: request.updatedAt,
          href: REQUESTS_HREF,
        });
      } else {
        items.push({
          id: `request-${request.id}-${request.status}-${request.updatedAt.getTime()}`,
          kind: 'request',
          tone: 'warning',
          title: `${request.storeName} te pide productos`,
          description: `${code(request.number)} · ${productsText} · ${request.status === StockRequestStatus.SOLICITADA ? 'por responder' : 'en preparación'}`,
          at: request.updatedAt,
          href: REQUESTS_HREF,
        });
      }
    }

    for (const movement of movements) {
      const label = TYPE_LABEL[movement.type];
      const what = `${movement.productName} · ${qty(movement.quantity)}`;
      if (movement.status === InventoryMovementStatus.PENDIENTE) {
        items.push({
          id: `movement-${movement.id}-${movement.status}`,
          kind: 'movement',
          tone: 'warning',
          title: `${label} por confirmar en ${storeNames.get(movement.posConfigId) ?? `Tienda ${movement.posConfigId}`}`,
          description: `${what} · registró ${movement.registeredByEmail}`,
          at: movement.occurredAt,
          href: MOVEMENTS_HREF,
        });
      } else {
        const confirmed = movement.status === InventoryMovementStatus.CONFIRMADO;
        items.push({
          id: `movement-${movement.id}-${movement.status}`,
          kind: 'movement',
          tone: confirmed ? 'success' : 'danger',
          title: confirmed ? `Confirmaron tu ${label.toLowerCase()}` : `Rechazaron tu ${label.toLowerCase()}`,
          description: confirmed ? what : `${what} · motivo: ${movement.rejectionReason ?? 'sin motivo'}`,
          at: movement.resolvedAt ?? movement.occurredAt,
          href: MOVEMENTS_HREF,
        });
      }
    }

    // Vendedor: cada informe semanal que le publicaron a su tienda.
    weeklyReports.forEach((report, index) => {
      items.push({
        id: `report-${report.id}-${report.publishedAt.getTime()}`,
        kind: 'report',
        tone: index === 0 ? 'success' : 'info',
        title: index === 0 ? 'Ya está tu informe semanal' : 'Informe semanal publicado',
        description: `Semana del ${dayMonth(report.weekStart)} al ${dayMonth(report.weekEnd)}. Toca para verlo.`,
        at: report.publishedAt,
        href: `${WEEKLY_REPORT_HREF}?informe=${report.id}`,
      });
    });

    // Admin/Finanzas: cada tarea del checklist que una tienda marcó como cumplida.
    for (const check of checklistDone) {
      items.push({
        id: `check-${check.id}`,
        kind: 'checklist',
        tone: 'success',
        title: `${check.storeName} cumplió: ${check.itemTitle}`,
        description: [check.itemDescription ? shorten(check.itemDescription, 140) : null, `Semana del ${dayMonth(check.weekStart)} al ${dayMonth(check.weekEnd)}`, `marcó ${check.doneByEmail}`]
          .filter(Boolean)
          .join(' · '),
        at: check.doneAt,
        href: `${BOARD_HREF}?tienda=${check.posConfigId}&semana=${check.weekEnd}#checklist`,
      });
    }

    items.push(...storeChecklists);

    items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    return items.slice(0, MAX);
  }

  /**
   * Listas de chequeo. A la tienda: un aviso cuando se acerca un bloque con
   * hora (unos minutos antes) y otro al empezar, mientras tenga actividades
   * sin marcar. A Admin/Finanzas: cada actividad que una tienda marcó "No".
   */
  private async storeChecklistNotices(user: AuthenticatedUser): Promise<NewNotification[]> {
    if (user.role !== Role.VENDEDOR && user.role !== Role.SUPER_ADMIN && user.role !== Role.FINANZAS) return [];
    if (!(await this.permissions.isEnabledForRole(user.role, CHECKLISTS_MODULE))) return [];

    if (user.role === Role.VENDEDOR) {
      const reminders = await this.storeChecklists.remindersFor(user);
      return reminders.map((reminder) => {
        const level = CHECKLIST_LEVEL_LABEL[reminder.level];
        const range = reminder.endTime ? `${formatStoreTime(reminder.startTime)} a ${formatStoreTime(reminder.endTime)}` : `desde las ${formatStoreTime(reminder.startTime)}`;
        const soon = reminder.phase === 'proximo';
        const start = storeDateTime(reminder.date, reminder.startTime);
        return {
          id: `chequeo-${reminder.date}-${reminder.key}-${reminder.phase}`,
          kind: 'chequeo' as const,
          tone: 'warning' as const,
          title: soon ? `Se acerca el chequeo de ${reminder.label}` : `Es hora del chequeo de ${reminder.label}`,
          description: soon
            ? `${level} · empieza a las ${formatStoreTime(reminder.startTime)} · ${reminder.total} actividades`
            : `${level} · ${range} · faltan ${reminder.pending} de ${reminder.total}`,
          at: soon ? new Date(start.getTime() - CHECKLIST_REMINDER_MINUTES * 60 * 1000) : start,
          href: `${CHECKLISTS_HREF}/${CHECKLIST_LEVEL_SLUG[reminder.level]}#bloque-${reminder.key}`,
        };
      });
    }

    const notices = await this.storeChecklists.noNoticesFor(user);
    return notices.map((notice) => ({
      id: `chequeo-no-${notice.id}-${notice.at.getTime()}`,
      kind: 'chequeo' as const,
      tone: 'danger' as const,
      title: `No se pudo «${shorten(notice.itemTitle, 80)}»`,
      description: `${notice.storeName} · ${CHECKLIST_LEVEL_LABEL[notice.level]} · ${notice.blockLabel} · ${dayMonth(notice.date)} · marcó ${notice.byName ?? notice.byEmail}`,
      note: notice.note ? shorten(notice.note, 140) : null,
      at: notice.at,
      href: `${CHECKLISTS_HREF}/${CHECKLIST_LEVEL_SLUG[notice.level]}?tienda=${notice.posConfigId}&fecha=${notice.date}`,
    }));
  }

  /** Solo a quien puede abrir la Pizarra (rol y permiso del módulo). */
  private async checklistNotices(user: AuthenticatedUser) {
    if (user.role !== Role.SUPER_ADMIN && user.role !== Role.FINANZAS) return [];
    if (!(await this.permissions.isEnabledForRole(user.role, BOARD_MODULE))) return [];
    return this.weeklyReports.recentChecksForNotification(user);
  }

  private async storeNames(): Promise<Map<number, string>> {
    const configs = await this.odooService.findPosConfigs({ domain: [['active', '=', true]] });
    return new Map(configs.map((config) => [config.id, config.name]));
  }
}
