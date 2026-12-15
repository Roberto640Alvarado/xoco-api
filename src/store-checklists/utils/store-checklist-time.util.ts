// Horas de los bloques de las listas de chequeo. Mismo offset fijo que
// common/utils/store-date.util.ts (El Salvador, UTC-6 todo el año).
const STORE_UTC_OFFSET_MS = -6 * 60 * 60 * 1000;

/** "HH:mm" -> minutos desde la medianoche. */
export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Minutos transcurridos del día local de la tienda en `now`. */
export function storeMinutesNow(now: Date = new Date()): number {
  const local = new Date(now.getTime() + STORE_UTC_OFFSET_MS);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** Día local + "HH:mm" -> el instante real (para ordenar y "hace 5 min"). */
export function storeDateTime(date: string, time: string): Date {
  return new Date(Date.parse(`${date}T${time}:00Z`) - STORE_UTC_OFFSET_MS);
}

/** "14:00" -> "2:00 p. m." (como se lee en la tienda). */
export function formatStoreTime(time: string): string {
  const total = timeToMinutes(time);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  const suffix = hours < 12 ? 'a. m.' : 'p. m.';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

export type BlockPhase = 'sin-horario' | 'proximo' | 'en-curso' | 'terminado';

/** En qué momento del día va un bloque con hora (solo tiene sentido para hoy). */
export function blockPhase(startTime: string | null, endTime: string | null, nowMinutes: number): BlockPhase {
  if (!startTime) return 'sin-horario';
  if (nowMinutes < timeToMinutes(startTime)) return 'proximo';
  if (!endTime || nowMinutes < timeToMinutes(endTime)) return 'en-curso';
  return 'terminado';
}
