import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { roundMoney } from '../../common/utils/money.util.js';
import { enumerateDates, shiftDate, todayStoreDate } from '../../common/utils/store-date.util.js';
import { GoalsService } from '../../goals/services/goals.service.js';
import { SalesGoalsService } from '../../sales-goals/services/sales-goals.service.js';
import { SalesService } from '../../sales/services/sales.service.js';
import { TicketGoalsService } from '../../ticket-goals/services/ticket-goals.service.js';
import type { DailySalesDoc, StoreDoc } from '../../sales/doc/sales.doc.js';
import {
  MonthGoalDoc,
  WeekComparisonDoc,
  WeeklyDailyPointDoc,
  WeeklyMonthGoalsDoc,
  WeeklyPaymentMixDoc,
  WeeklyReportKpisDoc,
  WeeklyTopProductDoc,
} from '../doc/weekly-report-kpis.doc.js';
import { WEEK_DAYS, weekStartOf } from '../utils/report-week.util.js';

const TOP_PRODUCTS = 5;
const STORES_CACHE_MS = 5 * 60 * 1000;

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function compare(current: number, previous: number, round: (value: number) => number = (value) => value): WeekComparisonDoc {
  return { current: round(current), previous: round(previous), changePercent: percentChange(current, previous) };
}

function sumDays(days: DailySalesDoc[]): { revenue: number; orders: number } {
  return days.reduce((acc, day) => ({ revenue: acc.revenue + day.totalRevenue, orders: acc.orders + day.orderCount }), { revenue: 0, orders: 0 });
}

function ticket(revenue: number, orders: number): number {
  return orders > 0 ? revenue / orders : 0;
}

/** reachPercent de los resúmenes de metas viene como fracción (0.852) o null. */
function toGoal(actual: number, target: number | null, reach: number | null): MonthGoalDoc {
  return { actual, target, reachPercent: reach === null ? null : Math.round(reach * 1000) / 10 };
}

// Calcula los KPIs del encabezado del informe con los servicios que ya usan
// las pantallas del panel (nunca consulta Odoo por su cuenta). Cada sección
// es independiente: si una falla, las demás se muestran igual y la que falló
// queda en `unavailable`.
@Injectable()
export class WeeklyReportKpisService {
  private readonly logger = new Logger(WeeklyReportKpisService.name);
  private storesCache: { stores: StoreDoc[]; expiresAt: number } | null = null;

  constructor(
    private readonly salesService: SalesService,
    private readonly goalsService: GoalsService,
    private readonly salesGoalsService: SalesGoalsService,
    private readonly ticketGoalsService: TicketGoalsService,
  ) {}

  /**
   * Tiendas activas (mismo listado que el filtro de tienda del panel). Se
   * guardan unos minutos en memoria: el guardado automático de la pizarra
   * valida la tienda en cada guardado y no hace falta ir a Odoo cada vez.
   */
  async stores(): Promise<StoreDoc[]> {
    if (this.storesCache && this.storesCache.expiresAt > Date.now()) return this.storesCache.stores;
    const stores = await this.salesService.findStores();
    this.storesCache = { stores, expiresAt: Date.now() + STORES_CACHE_MS };
    return stores;
  }

  async storeName(posConfigId: number): Promise<string> {
    const stores = await this.stores();
    const store = stores.find((item) => item.id === posConfigId);
    if (!store) throw new NotFoundException('Esa tienda no existe o está inactiva.');
    return store.name;
  }

  async compute(posConfigId: number, weekEnd: string): Promise<WeeklyReportKpisDoc> {
    const storeName = await this.storeName(posConfigId);
    const weekStart = weekStartOf(weekEnd);
    const today = todayStoreDate();
    const isWeekClosed = weekEnd < today;
    // Semana en curso: se compara contra el MISMO tramo de la semana pasada
    // (sáb→hoy vs. sáb→mismo día), si no la semana actual siempre "pierde".
    const throughDate = isWeekClosed ? weekEnd : today < weekStart ? weekStart : today;
    const previousWeekStart = shiftDate(weekStart, -WEEK_DAYS);
    const previousThroughDate = shiftDate(throughDate, -WEEK_DAYS);
    const unavailable: string[] = [];

    const section = async <T>(name: string, task: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        return await task();
      } catch (error) {
        this.logger.warn(`Informe semanal (${posConfigId}, ${weekEnd}): no se pudo calcular "${name}": ${error instanceof Error ? error.message : String(error)}`);
        unavailable.push(name);
        return fallback;
      }
    };

    const [days, previousDays, paymentMix, topProducts, monthGoals] = await Promise.all([
      section('ventas', () => this.salesService.findDailySummary({ dateFrom: weekStart, dateTo: weekEnd, posConfigId }), [] as DailySalesDoc[]),
      section('ventas', () => this.salesService.findDailySummary({ dateFrom: previousWeekStart, dateTo: shiftDate(weekEnd, -WEEK_DAYS), posConfigId }), [] as DailySalesDoc[]),
      section('medios de pago', () => this.paymentMix(posConfigId, weekStart, throughDate), null),
      section('productos', () => this.topProducts(posConfigId, weekStart, throughDate), [] as WeeklyTopProductDoc[]),
      this.monthGoals(posConfigId, throughDate, section),
    ]);

    const counted = days.filter((day) => day.date <= throughDate);
    const previousCounted = previousDays.filter((day) => day.date <= previousThroughDate);
    const current = sumDays(counted);
    const previous = sumDays(previousCounted);

    const daily: WeeklyDailyPointDoc[] = enumerateDates(weekStart, weekEnd).map((date) => {
      const day = days.find((item) => item.date === date);
      const previousDate = shiftDate(date, -WEEK_DAYS);
      const previousDay = previousDays.find((item) => item.date === previousDate);
      const future = date > throughDate;
      return {
        date,
        previousDate,
        revenue: future ? null : roundMoney(day?.totalRevenue ?? 0),
        orders: future ? null : (day?.orderCount ?? 0),
        previousRevenue: roundMoney(previousDay?.totalRevenue ?? 0),
        previousOrders: previousDay?.orderCount ?? 0,
      };
    });

    return {
      posConfigId,
      storeName,
      weekStart,
      weekEnd,
      throughDate,
      isWeekClosed,
      previousWeekStart,
      previousThroughDate,
      revenue: compare(current.revenue, previous.revenue, roundMoney),
      orders: compare(current.orders, previous.orders),
      averageTicket: compare(ticket(current.revenue, current.orders), ticket(previous.revenue, previous.orders), roundMoney),
      daily,
      paymentMix,
      topProducts,
      monthGoals,
      unavailable: [...new Set(unavailable)],
      generatedAt: new Date().toISOString(),
    };
  }

  private async paymentMix(posConfigId: number, dateFrom: string, dateTo: string): Promise<WeeklyPaymentMixDoc> {
    const summary = await this.salesService.findPaymentMethodsSummary({ dateFrom, dateTo, posConfigId });
    const total = summary.total.amountTotal;
    return {
      cash: summary.cash.amountTotal,
      other: summary.other.amountTotal,
      total,
      cashPercent: total > 0 ? Math.round((summary.cash.amountTotal / total) * 1000) / 10 : null,
      methods: summary.methods
        .filter((method) => method.amountTotal !== 0)
        .map((method) => ({
          name: method.paymentMethodName,
          isCash: method.type === 'cash',
          amount: roundMoney(method.amountTotal),
          count: method.paymentCount,
          percent: total > 0 ? Math.round((method.amountTotal / total) * 1000) / 10 : 0,
        })),
    };
  }

  private async topProducts(posConfigId: number, dateFrom: string, dateTo: string): Promise<WeeklyTopProductDoc[]> {
    const products = await this.salesService.findTopProducts({ dateFrom, dateTo, posConfigId, limit: TOP_PRODUCTS, order: 'desc' });
    return products.map((product) => ({
      productId: product.productId,
      productName: product.productName,
      quantity: product.totalQuantity,
      revenue: roundMoney(product.totalRevenue),
    }));
  }

  private async monthGoals(
    posConfigId: number,
    throughDate: string,
    section: <T>(name: string, task: () => Promise<T>, fallback: T) => Promise<T>,
  ): Promise<WeeklyMonthGoalsDoc> {
    const [year, month] = throughDate.slice(0, 7).split('-').map(Number);
    const query = { year, month };
    const [sales, visits, averageTicket] = await Promise.all([
      section(
        'meta de venta',
        async () => {
          const item = (await this.salesGoalsService.getSummary(query)).find((row) => row.posConfigId === posConfigId);
          return item ? toGoal(roundMoney(item.actualRevenue), item.targetRevenue === null ? null : roundMoney(item.targetRevenue), item.reachPercent) : null;
        },
        null,
      ),
      section(
        'meta de visitas',
        async () => {
          const item = (await this.goalsService.getSummary(query)).find((row) => row.posConfigId === posConfigId);
          return item ? toGoal(item.actualOrders, item.targetOrders, item.reachPercent) : null;
        },
        null,
      ),
      section(
        'meta de ticket promedio',
        async () => {
          const item = (await this.ticketGoalsService.getSummary(query)).find((row) => row.posConfigId === posConfigId);
          return item
            ? toGoal(roundMoney(item.actualAverageTicket), item.targetAverageTicket === null ? null : roundMoney(item.targetAverageTicket), item.reachPercent)
            : null;
        },
        null,
      ),
    ]);
    return { year, month, isCurrentMonth: throughDate.slice(0, 7) === todayStoreDate().slice(0, 7), sales, visits, averageTicket };
  }
}
