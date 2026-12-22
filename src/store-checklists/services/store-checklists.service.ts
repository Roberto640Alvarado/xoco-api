import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role, StoreChecklistLevel, StoreChecklistMark, StoreChecklistStatus } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { enumerateDates, shiftDate, todayStoreDate } from '../../common/utils/store-date.util.js';
import type { StoreDoc } from '../../sales/doc/sales.doc.js';
import { SalesService } from '../../sales/services/sales.service.js';
import { UsersService } from '../../users/services/users.service.js';
import { CHECKLIST_LEVEL_LABEL, CHECKLIST_LEVELS, CHECKLIST_REMINDER_MINUTES } from '../constants/store-checklist.const.js';
import type { ChecklistDayQueryDto } from '../dto/checklist-query.dto.js';
import type { SetChecklistMarkDto } from '../dto/set-checklist-mark.dto.js';
import type {
  ChecklistBlockReminder,
  ChecklistCountDoc,
  ChecklistDayBlockDoc,
  ChecklistDayDoc,
  ChecklistDayLevelDoc,
  ChecklistNoNotice,
  ChecklistWeekDoc,
} from '../doc/store-checklist.doc.js';
import { StoreChecklistMarksRepository } from '../repositories/store-checklist-marks.repository.js';
import type { ChecklistBlockTemplate } from '../types/store-checklist.types.js';
import { blockPhase, storeMinutesNow, timeToMinutes } from '../utils/store-checklist-time.util.js';
import { StoreChecklistTemplatesService } from './store-checklist-templates.service.js';

const STORES_CACHE_MS = 5 * 60 * 1000;
/** Avisos de "No" que ve la campana de Admin/Finanzas. */
const NO_NOTICE_DAYS = 2;
const NO_NOTICE_MAX = 25;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const markKey = (blockKey: string, itemId: string) => `${blockKey}:${itemId}`;
const isManager = (role: Role) => role === Role.SUPER_ADMIN || role === Role.FINANZAS;

/** Lunes de la semana de `date`. */
function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return shiftDate(date, day === 0 ? -6 : 1 - day);
}

function count(blocks: ChecklistBlockTemplate[], marks: Map<string, StoreChecklistStatus>): ChecklistCountDoc {
  let done = 0;
  let no = 0;
  let total = 0;
  for (const block of blocks) {
    for (const item of block.items) {
      total += 1;
      const status = marks.get(markKey(block.key, item.id));
      if (status === StoreChecklistStatus.HECHO) done += 1;
      else if (status === StoreChecklistStatus.NO) no += 1;
    }
  }
  return { done, no, total };
}

/**
 * Listas de chequeo diarias de las tiendas: la hoja del día (la tienda marca,
 * Admin/Finanzas consultan), el cumplimiento de la semana y lo que va a la
 * campana (recordatorio de bloques con hora para la tienda; las actividades
 * marcadas "No" para Admin/Finanzas).
 */
@Injectable()
export class StoreChecklistsService {
  private storesCache: { stores: StoreDoc[]; expiresAt: number } | null = null;

  constructor(
    private readonly templates: StoreChecklistTemplatesService,
    private readonly marks: StoreChecklistMarksRepository,
    private readonly salesService: SalesService,
    private readonly usersService: UsersService,
  ) {}

  async getDay(user: AuthenticatedUser, query: ChecklistDayQueryDto): Promise<ChecklistDayDoc> {
    const posConfigId = this.storeFor(user, query.posConfigId);
    const today = todayStoreDate();
    const date = query.date ?? today;
    if (!DATE_PATTERN.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new BadRequestException('La fecha no es válida.');
    if (date > today) throw new BadRequestException('Ese día todavía no llega.');
    const [storeName, blocks, marks] = await Promise.all([this.storeName(posConfigId), this.templates.findAll(), this.marks.findDay(posConfigId, date)]);
    return this.toDay(posConfigId, storeName, date, today, blocks, marks, user.role === Role.VENDEDOR);
  }

  /** La tienda marca una actividad de hoy (o la desmarca con status null) y recibe la hoja actualizada. */
  async setMark(user: AuthenticatedUser, dto: SetChecklistMarkDto): Promise<ChecklistDayDoc> {
    if (user.role !== Role.VENDEDOR) throw new ForbiddenException('Solo la tienda marca su lista de chequeo.');
    const posConfigId = this.storeFor(user);
    const date = todayStoreDate();
    const blocks = await this.templates.findAll();
    const block = blocks.find((candidate) => candidate.key === dto.blockKey);
    const item = block?.items.find((candidate) => candidate.id === dto.itemId);
    if (!block || !item) throw new NotFoundException('Esa actividad ya no está en la lista. Actualiza la página.');

    if (dto.status === null) {
      await this.marks.remove(posConfigId, date, block.key, item.id);
    } else {
      const note = dto.note?.trim() || null;
      if (dto.status === StoreChecklistStatus.NO && !note) throw new BadRequestException('Cuéntanos en una nota por qué no se pudo hacer.');
      const account = await this.usersService.findById(user.id);
      await this.marks.save({
        posConfigId,
        date,
        blockKey: block.key,
        blockLabel: block.label,
        level: block.level,
        itemId: item.id,
        itemTitle: item.title,
        status: dto.status,
        note: dto.status === StoreChecklistStatus.NO ? note : null,
        byEmail: user.email,
        byName: account?.name?.trim() || null,
      });
    }
    return this.getDay(user, {});
  }

  /** Cuadrícula tiendas × días (lunes a domingo) con lo hecho por nivel. Solo Admin/Finanzas. */
  async getWeek(date?: string): Promise<ChecklistWeekDoc> {
    const today = todayStoreDate();
    const weekStart = mondayOf(date ?? today);
    const weekEnd = shiftDate(weekStart, 6);
    const dates = enumerateDates(weekStart, weekEnd);
    const [stores, blocks, marks] = await Promise.all([this.stores(), this.templates.findAll(), this.marks.findRange(weekStart, weekEnd)]);

    const byStoreDay = new Map<string, Map<string, StoreChecklistStatus>>();
    for (const mark of marks) {
      const key = `${mark.posConfigId}|${mark.date}`;
      let day = byStoreDay.get(key);
      if (!day) byStoreDay.set(key, (day = new Map()));
      day.set(markKey(mark.blockKey, mark.itemId), mark.status);
    }
    const byLevel = (level: StoreChecklistLevel) => blocks.filter((block) => block.level === level);
    const servicio = byLevel(StoreChecklistLevel.SERVICIO);
    const administrador = byLevel(StoreChecklistLevel.ADMINISTRADOR);
    const encargado = byLevel(StoreChecklistLevel.ENCARGADO);
    const cajero = byLevel(StoreChecklistLevel.CAJERO);

    return {
      weekStart,
      weekEnd,
      today,
      dates,
      stores: stores.map((store) => ({
        posConfigId: store.id,
        storeName: store.name,
        days: dates.map((day) => {
          const dayMarks = byStoreDay.get(`${store.id}|${day}`) ?? new Map<string, StoreChecklistStatus>();
          return {
            date: day,
            future: day > today,
            servicio: count(servicio, dayMarks),
            administrador: count(administrador, dayMarks),
            encargado: count(encargado, dayMarks),
            cajero: count(cajero, dayMarks),
          };
        }),
      })),
    };
  }

  /**
   * Campana de la tienda: los bloques con hora de hoy que empiezan en los
   * próximos minutos o están en curso y todavía tienen actividades sin marcar.
   */
  async remindersFor(user: AuthenticatedUser, now: Date = new Date()): Promise<ChecklistBlockReminder[]> {
    if (user.role !== Role.VENDEDOR || !user.posConfigId) return [];
    const nowMinutes = storeMinutesNow(now);
    const date = todayStoreDate();
    const timed = (await this.templates.findAll()).filter((block) => {
      if (!block.startTime || block.items.length === 0) return false;
      const phase = blockPhase(block.startTime, block.endTime, nowMinutes);
      return phase === 'en-curso' || (phase === 'proximo' && timeToMinutes(block.startTime) - nowMinutes <= CHECKLIST_REMINDER_MINUTES);
    });
    if (timed.length === 0) return [];
    const marked = new Set((await this.marks.findDay(user.posConfigId, date)).map((mark) => markKey(mark.blockKey, mark.itemId)));
    return timed
      .map((block) => {
        const pending = block.items.filter((item) => !marked.has(markKey(block.key, item.id))).length;
        return {
          date,
          key: block.key,
          level: block.level,
          label: block.label,
          startTime: block.startTime as string,
          endTime: block.endTime,
          phase: blockPhase(block.startTime, block.endTime, nowMinutes) as 'proximo' | 'en-curso',
          pending,
          total: block.items.length,
        };
      })
      .filter((reminder) => reminder.pending > 0);
  }

  /** Campana de Admin/Finanzas: lo que las tiendas marcaron "No" en los últimos días. */
  async noNoticesFor(user: AuthenticatedUser): Promise<ChecklistNoNotice[]> {
    if (!isManager(user.role)) return [];
    const since = new Date(Date.now() - NO_NOTICE_DAYS * 24 * 60 * 60 * 1000);
    const marks = await this.marks.findNoSince(since, NO_NOTICE_MAX);
    if (marks.length === 0) return [];
    const names = new Map((await this.stores()).map((store) => [store.id, store.name]));
    return marks.map((mark) => ({
      id: mark.id,
      posConfigId: mark.posConfigId,
      storeName: names.get(mark.posConfigId) ?? `Tienda ${mark.posConfigId}`,
      date: mark.date,
      level: mark.level,
      blockLabel: mark.blockLabel,
      itemTitle: mark.itemTitle,
      note: mark.note ?? null,
      byEmail: mark.byEmail,
      byName: mark.byName ?? null,
      at: mark.at,
    }));
  }

  private toDay(
    posConfigId: number,
    storeName: string,
    date: string,
    today: string,
    blocks: ChecklistBlockTemplate[],
    marks: StoreChecklistMark[],
    canMark: boolean,
  ): ChecklistDayDoc {
    const isToday = date === today;
    const nowMinutes = storeMinutesNow();
    const byKey = new Map(marks.map((mark) => [markKey(mark.blockKey, mark.itemId), mark]));
    const statuses = new Map(marks.map((mark) => [markKey(mark.blockKey, mark.itemId), mark.status]));

    const levels: ChecklistDayLevelDoc[] = CHECKLIST_LEVELS.map((level) => {
      const levelBlocks = blocks.filter((block) => block.level === level);
      const dayBlocks: ChecklistDayBlockDoc[] = levelBlocks.map((block) => ({
        key: block.key,
        label: block.label,
        startTime: block.startTime,
        endTime: block.endTime,
        phase: isToday ? blockPhase(block.startTime, block.endTime, nowMinutes) : 'sin-horario',
        minutes: block.items.reduce((sum, item) => sum + (item.minutes ?? 0), 0),
        ...count([block], statuses),
        items: block.items.map((item) => {
          const mark = byKey.get(markKey(block.key, item.id));
          return {
            ...item,
            mark: mark ? { status: mark.status, note: mark.note ?? null, byEmail: mark.byEmail, byName: mark.byName ?? null, at: mark.at } : null,
          };
        }),
      }));
      return {
        level,
        label: CHECKLIST_LEVEL_LABEL[level],
        minutes: dayBlocks.reduce((sum, block) => sum + block.minutes, 0),
        ...count(levelBlocks, statuses),
        blocks: dayBlocks,
      };
    });

    return { posConfigId, storeName, date, isToday, editable: isToday && canMark, levels };
  }

  /** La tienda siempre es la del usuario; Admin/Finanzas deben decir cuál. */
  private storeFor(user: AuthenticatedUser, requested?: number): number {
    if (user.role === Role.VENDEDOR) {
      if (!user.posConfigId) throw new ForbiddenException('Tu usuario no tiene una tienda asignada.');
      return user.posConfigId;
    }
    if (!isManager(user.role)) throw new ForbiddenException('No tienes acceso a las listas de chequeo.');
    if (!requested) throw new BadRequestException('Elige una tienda.');
    return requested;
  }

  private async stores(): Promise<StoreDoc[]> {
    if (this.storesCache && this.storesCache.expiresAt > Date.now()) return this.storesCache.stores;
    const stores = await this.salesService.findStores();
    this.storesCache = { stores, expiresAt: Date.now() + STORES_CACHE_MS };
    return stores;
  }

  private async storeName(posConfigId: number): Promise<string> {
    const store = (await this.stores()).find((candidate) => candidate.id === posConfigId);
    if (!store) throw new NotFoundException('Esa tienda no existe o está inactiva.');
    return store.name;
  }
}
