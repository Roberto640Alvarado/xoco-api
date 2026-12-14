// Secciones de números que puede llevar el informe de la tienda. En la
// Pizarra se marcan con un check las que se agregan; la tienda ve solo esas.
export enum WeeklyReportSection {
  RESUMEN = 'resumen',
  DESTACADOS = 'destacados',
  METAS = 'metas',
  VENTA_DIARIA = 'venta-diaria',
  CLIENTES_TICKET = 'clientes-ticket',
  PAGOS = 'pagos',
  PRODUCTOS = 'productos',
}

export const ALL_WEEKLY_REPORT_SECTIONS: WeeklyReportSection[] = Object.values(WeeklyReportSection);

/**
 * Lee las secciones guardadas. Los informes de antes de que existieran no
 * las tienen (null): esos muestran todas, como hasta ahora.
 */
export function normalizeSections(value: unknown): WeeklyReportSection[] {
  if (!Array.isArray(value)) return [...ALL_WEEKLY_REPORT_SECTIONS];
  const valid = new Set(ALL_WEEKLY_REPORT_SECTIONS as string[]);
  // Siempre en el orden de la pantalla, sin repetidos.
  return ALL_WEEKLY_REPORT_SECTIONS.filter((section) => value.includes(section) && valid.has(section));
}
