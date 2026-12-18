// Contra qué día se compara "Ventas de hoy" / "Visitas de hoy" en el Inicio
// (siempre hasta la misma hora).
export enum TodayCompare {
  /** El mismo día de la semana pasada (hace 7 días). */
  SEMANA = 'semana',
  /** Ayer. */
  AYER = 'ayer',
  /** El mismo número de día del mes anterior (o su último día si no existe). */
  MES = 'mes',
  /** La misma fecha del año pasado (29 feb -> 28 feb). */
  ANIO = 'anio',
  /** Un día elegido a mano (ver FindTodaySalesQueryDto.compareDate). */
  FECHA = 'fecha',
}
