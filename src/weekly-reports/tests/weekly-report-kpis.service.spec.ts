import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalsService } from '../../goals/services/goals.service.js';
import type { SalesGoalsService } from '../../sales-goals/services/sales-goals.service.js';
import type { SalesService } from '../../sales/services/sales.service.js';
import type { TicketGoalsService } from '../../ticket-goals/services/ticket-goals.service.js';
import { WeeklyReportKpisService, percentChange } from '../services/weekly-report-kpis.service.js';

const day = (date: string, totalRevenue: number, orderCount: number) => ({ date, totalRevenue, orderCount, totalTax: 0 });

function setup(overrides: { failPayments?: boolean } = {}) {
  const sales = {
    findStores: vi.fn(async () => [{ id: 1, name: 'CENTRIKA' }]),
    findDailySummary: vi.fn(async ({ dateFrom }: { dateFrom: string }) =>
      dateFrom === '2026-11-28'
        ? [day('2026-11-28', 100, 4), day('2026-11-29', 200, 5), day('2026-11-30', 50, 1), day('2026-12-01', 0, 0), day('2026-12-02', 0, 0), day('2026-12-03', 0, 0), day('2026-12-04', 0, 0)]
        : [day('2026-11-21', 80, 4), day('2026-11-22', 120, 4), day('2026-11-23', 50, 2), day('2026-11-24', 999, 9), day('2026-11-25', 0, 0), day('2026-11-26', 0, 0), day('2026-11-27', 0, 0)],
    ),
    findPaymentMethodsSummary: vi.fn(async () => {
      if (overrides.failPayments) throw new Error('Odoo tardó');
      return { cash: { amountTotal: 140, paymentCount: 3 }, other: { amountTotal: 210, paymentCount: 7 }, total: { amountTotal: 350, paymentCount: 10 }, methods: [
        { paymentMethodId: 2, paymentMethodName: 'POS BAC', type: 'bank', paymentCount: 7, amountTotal: 210 },
        { paymentMethodId: 1, paymentMethodName: 'Efectivo', type: 'cash', paymentCount: 3, amountTotal: 140 },
        { paymentMethodId: 3, paymentMethodName: 'Pedidos YA', type: 'bank', paymentCount: 0, amountTotal: 0 },
      ] };
    }),
    findTopProducts: vi.fn(async () => [{ productId: 7, productName: 'Bombones x6', totalQuantity: 12, totalRevenue: 96.456 }]),
  };
  const goals = { getSummary: vi.fn(async () => [{ posConfigId: 1, actualOrders: 40, targetOrders: 50, reachPercent: 0.8 }]) };
  const salesGoals = { getSummary: vi.fn(async () => [{ posConfigId: 1, actualRevenue: 1000, targetRevenue: 2000, reachPercent: 0.5 }]) };
  const ticketGoals = { getSummary: vi.fn(async () => [{ posConfigId: 2, actualAverageTicket: 9, targetAverageTicket: 10, reachPercent: 0.9 }]) };
  const service = new WeeklyReportKpisService(
    sales as unknown as SalesService,
    goals as unknown as GoalsService,
    salesGoals as unknown as SalesGoalsService,
    ticketGoals as unknown as TicketGoalsService,
  );
  return { service, sales };
}

describe('percentChange', () => {
  it('redondea a 1 decimal y evita dividir entre cero', () => {
    expect(percentChange(350, 250)).toBe(40);
    expect(percentChange(1, 3)).toBe(-66.7);
    expect(percentChange(5, 0)).toBeNull();
  });
});

describe('WeeklyReportKpisService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Lunes 30 nov 2026, 15:00 en El Salvador (21:00 UTC): semana en curso.
    vi.setSystemTime(new Date('2026-11-30T21:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('semana en curso: compara sáb→hoy contra el mismo tramo de la semana pasada', async () => {
    const { service } = setup();
    const kpis = await service.compute(1, '2026-12-04');
    expect(kpis).toMatchObject({ storeName: 'CENTRIKA', weekStart: '2026-11-28', throughDate: '2026-11-30', isWeekClosed: false, previousThroughDate: '2026-11-23' });
    // 100+200+50 = 350 vs 80+120+50 = 250 (el martes 24 de 999 no cuenta todavía)
    expect(kpis.revenue).toEqual({ current: 350, previous: 250, changePercent: 40 });
    expect(kpis.orders).toEqual({ current: 10, previous: 10, changePercent: 0 });
    expect(kpis.averageTicket).toEqual({ current: 35, previous: 25, changePercent: 40 });
    expect(kpis.daily).toHaveLength(7);
    expect(kpis.daily[3]).toMatchObject({ date: '2026-12-01', revenue: null, orders: null, previousRevenue: 999 });
    expect(kpis.paymentMix).toEqual({
      cash: 140,
      other: 210,
      total: 350,
      cashPercent: 40,
      methods: [
        { name: 'POS BAC', isCash: false, amount: 210, count: 7, percent: 60 },
        { name: 'Efectivo', isCash: true, amount: 140, count: 3, percent: 40 },
      ],
    });
    expect(kpis.topProducts).toEqual([{ productId: 7, productName: 'Bombones x6', quantity: 12, revenue: 96.46 }]);
    expect(kpis.monthGoals).toMatchObject({
      year: 2026,
      month: 11,
      isCurrentMonth: true,
      sales: { actual: 1000, target: 2000, reachPercent: 50 },
      visits: { actual: 40, target: 50, reachPercent: 80 },
      averageTicket: null,
    });
    expect(kpis.unavailable).toEqual([]);
  });

  it('si una sección falla, el resto sale igual y se avisa cuál faltó', async () => {
    const { service } = setup({ failPayments: true });
    const kpis = await service.compute(1, '2026-12-04');
    expect(kpis.paymentMix).toBeNull();
    expect(kpis.unavailable).toEqual(['medios de pago']);
    expect(kpis.revenue.current).toBe(350);
  });

  it('guarda las tiendas unos minutos para no ir a Odoo en cada guardado', async () => {
    const { service, sales } = setup();
    await service.storeName(1);
    await service.storeName(1);
    expect(sales.findStores).toHaveBeenCalledTimes(1);
    await expect(service.storeName(5)).rejects.toThrow('Esa tienda no existe o está inactiva.');
  });
});
