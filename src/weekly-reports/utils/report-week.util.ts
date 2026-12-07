import { shiftDate, todayStoreDate } from '../../common/utils/store-date.util.js';

// Semana del informe: de SÁBADO a VIERNES (día local de la tienda). Se
// identifica siempre por su viernes (`weekEnd`), que es el día en que el
// negocio revisa el rendimiento de cada tienda.

export const WEEK_DAYS = 7;
const FRIDAY = 5;

function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function isValidStoreDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function isFriday(date: string): boolean {
  return isValidStoreDate(date) && weekday(date) === FRIDAY;
}

/** Sábado con el que empieza la semana que cierra en `weekEnd` (viernes). */
export function weekStartOf(weekEnd: string): string {
  return shiftDate(weekEnd, -(WEEK_DAYS - 1));
}

/** Viernes de la semana (sáb–vie) a la que pertenece `date`. */
export function weekEndOf(date: string): string {
  const daysUntilFriday = (FRIDAY - weekday(date) + WEEK_DAYS) % WEEK_DAYS;
  return shiftDate(date, daysUntilFriday);
}

/** Viernes de la semana en curso (hoy, día local de la tienda). */
export function currentWeekEnd(): string {
  return weekEndOf(todayStoreDate());
}
