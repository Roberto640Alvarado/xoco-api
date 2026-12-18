import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { OdooService } from '../../odoo/services/odoo.service.js';
import type { OdooPosOrder } from '../../odoo/types/odoo-entities.types.js';
import { fetchAllOdooPages } from '../../common/utils/odoo-pagination.util.js';
import { shiftDate, toStoreDate, toStoreTime, todayStoreDate } from '../../common/utils/store-date.util.js';
import { buildPosOrdersDomain } from '../builders/pos-order-domain.builder.js';
import { TodayCompare } from '../enums/today-compare.enum.js';

export interface TodayHourDoc {
  hour: number;
  total: number;
  orders: number;
  /** Lo vendido en esa misma hora el mismo día de la semana pasada. */
  lastWeekTotal: number;
  /** Órdenes (visitas) en esa misma hora el mismo día de la semana pasada. */
  lastWeekOrders: number;
}

export interface TodayStoreDoc {
  posConfigId: number;
  storeName: string;
  total: number;
  orders: number;
  averageTicket: number;
  /** Lo vendido la semana pasada (mismo día) hasta esta misma hora. */
  lastWeekToNow: number;
  /** Variación contra la semana pasada a esta hora, en % (null si la semana pasada fue 0). */
  changePct: number | null;
  lastOrderTime: string | null;
  bestHour: number | null;
  /** Órdenes (visitas) de la semana pasada hasta esta misma hora. */
  lastWeekOrdersToNow: number;
  /** Variación de visitas contra la semana pasada a esta hora, en % (null si fue 0). */
  ordersChangePct: number | null;
  /** Hora con más órdenes hoy (visitas). */
  busiestHour: number | null;
  byHour: TodayHourDoc[];
}

export interface TodaySalesDoc {
  date: string;
  /** Contra qué se compara (ver TodayCompare). Los campos "lastWeek*" traen los datos de ese día. */
  compare: TodayCompare;
  /** El día con que se compara (YYYY-MM-DD). */
  compareDate: string;
  /** Igual que compareDate; se mantiene por compatibilidad. */
  lastWeekDate: string;
  /** Hora local de El Salvador en que se calculó ("14:35"). */
  asOf: string;
  totals: Omit<TodayStoreDoc, 'posConfigId' | 'storeName'>;
  stores: TodayStoreDoc[];
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** El día contra el que se compara hoy, según la opción elegida (`custom` para TodayCompare.FECHA). */
export function compareDateFor(date: string, compare: TodayCompare, custom?: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const pad = (value: number) => String(value).padStart(2, '0');
  switch (compare) {
    case TodayCompare.AYER:
      return shiftDate(date, -1);
    case TodayCompare.MES: {
      const prevYear = month === 1 ? year - 1 : year;
      const prevMonth = month === 1 ? 12 : month - 1;
      return `${prevYear}-${pad(prevMonth)}-${pad(Math.min(day, daysInMonth(prevYear, prevMonth)))}`;
    }
    case TodayCompare.FECHA:
      if (!custom || custom >= date) throw new BadRequestException('Elige un día anterior a hoy para comparar.');
      return custom;
    case TodayCompare.ANIO:
      return `${year - 1}-${pad(month)}-${pad(Math.min(day, daysInMonth(year - 1, month)))}`;
    default:
      return shiftDate(date, -7);
  }
}

const round = (value: number) => Math.round(value * 100) / 100;

function emptyHours(): TodayHourDoc[] {
  return Array.from({ length: 24 }, (_, hour) => ({ hour, total: 0, orders: 0, lastWeekTotal: 0, lastWeekOrders: 0 }));
}

function summarize(today: OdooPosOrder[], lastWeek: OdooPosOrder[], now: string): Omit<TodayStoreDoc, 'posConfigId' | 'storeName'> {
  const byHour = emptyHours();
  let total = 0;
  let lastOrderTime: string | null = null;
  for (const order of today) {
    const time = toStoreTime(order.date_order);
    const slot = byHour[Number(time.slice(0, 2))];
    slot.total += order.amount_total;
    slot.orders += 1;
    total += order.amount_total;
    if (!lastOrderTime || time > lastOrderTime) lastOrderTime = time;
  }
  let lastWeekToNow = 0;
  let lastWeekOrdersToNow = 0;
  for (const order of lastWeek) {
    const time = toStoreTime(order.date_order);
    const slot = byHour[Number(time.slice(0, 2))];
    slot.lastWeekTotal += order.amount_total;
    slot.lastWeekOrders += 1;
    if (time <= now) {
      lastWeekToNow += order.amount_total;
      lastWeekOrdersToNow += 1;
    }
  }
  const best = byHour.reduce<TodayHourDoc | null>((top, slot) => (slot.total > 0 && (!top || slot.total > top.total) ? slot : top), null);
  const busiest = byHour.reduce<TodayHourDoc | null>((top, slot) => (slot.orders > 0 && (!top || slot.orders > top.orders) ? slot : top), null);
  return {
    total: round(total),
    orders: today.length,
    averageTicket: today.length ? round(total / today.length) : 0,
    lastWeekToNow: round(lastWeekToNow),
    changePct: lastWeekToNow > 0 ? round(((total - lastWeekToNow) / lastWeekToNow) * 100) : null,
    lastOrderTime,
    bestHour: best?.hour ?? null,
    lastWeekOrdersToNow,
    ordersChangePct: lastWeekOrdersToNow > 0 ? round(((today.length - lastWeekOrdersToNow) / lastWeekOrdersToNow) * 100) : null,
    busiestHour: busiest?.hour ?? null,
    byHour: byHour.map((slot) => ({ ...slot, total: round(slot.total), lastWeekTotal: round(slot.lastWeekTotal) })),
  };
}

// "Ventas de hoy" del Inicio: lo que va del día por tienda y por hora, contra
// otro día hasta la misma hora (por defecto, el mismo día de la semana pasada;
// también ayer, el mismo día del mes anterior o del año pasado — TodayCompare). Venta de caja (POS),
// sin canceladas — la misma fuente que el Resumen.
@Injectable()
export class TodaySalesService {
  private readonly logger = new Logger(TodaySalesService.name);

  constructor(private readonly odooService: OdooService) {}

  async findToday(posConfigId?: number, compare: TodayCompare = TodayCompare.SEMANA, customDate?: string): Promise<TodaySalesDoc> {
    const date = todayStoreDate();
    const lastWeekDate = compareDateFor(date, compare, customDate);
    const now = toStoreTime(new Date().toISOString().slice(0, 19).replace('T', ' '));

    const fetchDay = (day: string) =>
      fetchAllOdooPages(
        (options) => this.odooService.findPosOrders(options),
        buildPosOrdersDomain(day, day, posConfigId, { excludeCancelled: true }),
        `ventas de hoy (${day})`,
        this.logger,
      );
    const [today, lastWeek, configs] = await Promise.all([
      fetchDay(date),
      fetchDay(lastWeekDate),
      this.odooService.findPosConfigs({ domain: [['active', '=', true]], order: 'name asc' }),
    ]);

    const storeIds = posConfigId ? [posConfigId] : configs.map((config) => config.id);
    const nameById = new Map(configs.map((config) => [config.id, config.name]));
    const byStore = (orders: OdooPosOrder[], id: number) => orders.filter((order) => order.config_id !== false && order.config_id[0] === id);

    const stores = storeIds
      .map((id) => ({ posConfigId: id, storeName: nameById.get(id) ?? `Tienda ${id}`, ...summarize(byStore(today, id), byStore(lastWeek, id), now) }))
      .sort((a, b) => b.total - a.total);

    return {
      date,
      compare,
      compareDate: lastWeekDate,
      lastWeekDate,
      asOf: now,
      totals: summarize(
        today.filter((order) => toStoreDate(order.date_order) === date),
        lastWeek.filter((order) => toStoreDate(order.date_order) === lastWeekDate),
        now,
      ),
      stores,
    };
  }
}
