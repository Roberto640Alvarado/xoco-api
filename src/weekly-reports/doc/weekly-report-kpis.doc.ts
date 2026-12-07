// KPIs automáticos del encabezado del informe semanal. Salen de los mismos
// reportes del panel (Venta diaria, Efectivo vs. otros medios, Productos y
// las metas del mes), filtrados a UNA tienda. Al publicar se congelan en el
// informe (`publishedKpis`): lo que se presentó el viernes no cambia aunque
// Odoo se ajuste después.

/** Valor de la semana contra el mismo tramo de la semana anterior. */
export interface WeekComparisonDoc {
  current: number;
  previous: number;
  /** % de cambio (21.5 = +21.5%). null si la semana anterior fue 0. */
  changePercent: number | null;
}

export interface WeeklyDailyPointDoc {
  date: string;
  /** Mismo día de la semana anterior. */
  previousDate: string;
  /** null en los días de la semana que todavía no llegan. */
  revenue: number | null;
  orders: number | null;
  previousRevenue: number;
  previousOrders: number;
}

export interface WeeklyTopProductDoc {
  productId: number;
  productName: string;
  quantity: number;
  revenue: number;
}

/** Un método de pago de la semana (Efectivo, POS BAC, Pedidos YA...), tal como se llama en Odoo. */
export interface WeeklyPaymentMethodDoc {
  name: string;
  /** true si Odoo lo marca como efectivo (pos.payment.method.type = "cash"). */
  isCash: boolean;
  amount: number;
  /** Cantidad de pagos con este método. */
  count: number;
  /** % del total (0-100, un decimal). */
  percent: number;
}

export interface WeeklyPaymentMixDoc {
  cash: number;
  other: number;
  total: number;
  /** % del total en efectivo (0-100). null si no hubo ventas. */
  cashPercent: number | null;
  /** Desglose por método, de mayor a menor monto. */
  methods: WeeklyPaymentMethodDoc[];
}

/** Meta del mes: real a la fecha (hasta ayer en el mes en curso) contra meta. */
export interface MonthGoalDoc {
  actual: number;
  target: number | null;
  /** Alcance en % (85.2 = 85.2%). null si no hay meta configurada. */
  reachPercent: number | null;
}

export interface WeeklyMonthGoalsDoc {
  year: number;
  month: number;
  isCurrentMonth: boolean;
  sales: MonthGoalDoc | null;
  visits: MonthGoalDoc | null;
  averageTicket: MonthGoalDoc | null;
}

export interface WeeklyReportKpisDoc {
  posConfigId: number;
  storeName: string;
  weekStart: string;
  weekEnd: string;
  /** Último día contado: el viernes si la semana ya cerró, si no hoy. */
  throughDate: string;
  isWeekClosed: boolean;
  previousWeekStart: string;
  previousThroughDate: string;
  revenue: WeekComparisonDoc;
  orders: WeekComparisonDoc;
  averageTicket: WeekComparisonDoc;
  daily: WeeklyDailyPointDoc[];
  paymentMix: WeeklyPaymentMixDoc | null;
  topProducts: WeeklyTopProductDoc[];
  monthGoals: WeeklyMonthGoalsDoc;
  /** Secciones que no se pudieron calcular (Odoo tardó o falló), para avisarlo en pantalla. */
  unavailable: string[];
  generatedAt: string;
}
