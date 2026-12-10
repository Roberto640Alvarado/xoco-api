// Odoo (odoo.sh / SaaS) responde 429 "Too Many Requests" cuando le llegan
// demasiadas llamadas juntas — pasa cuando muchas tiendas abren el panel a la
// vez (conteo, movimientos, solicitudes, avisos...). Para no tumbar la
// pantalla: (1) nunca hay más de MAX_CONCURRENT llamadas a Odoo al mismo
// tiempo (el resto espera en cola) y (2) un 429/503 se reintenta con espera
// creciente (o la que pida Odoo en Retry-After) antes de rendirse.

export const ODOO_MAX_CONCURRENT = 4;
export const ODOO_MAX_RETRIES = 3;
const BASE_DELAY_MS = 600;
const MAX_DELAY_MS = 8_000;

// Estados HTTP que significan "espera y vuelve a intentar".
export const ODOO_RETRYABLE_STATUSES: ReadonlySet<number> = new Set([429, 503]);

// Cola simple: a lo más `limit` tareas corriendo; las demás esperan su turno.
export class ConcurrencyLimiter {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly limit: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
}

// Cuánto esperar antes del reintento `attempt` (0, 1, 2...): lo que diga
// Retry-After (segundos) si viene, si no 600ms, 1.2s, 2.4s... con algo de azar
// para que varias tiendas no reintenten en el mismo milisegundo.
export function retryDelayMs(attempt: number, retryAfterHeader?: string | null, random: () => number = Math.random): number {
  const seconds = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, MAX_DELAY_MS);
  const backoff = BASE_DELAY_MS * 2 ** attempt;
  return Math.min(backoff + Math.floor(random() * 250), MAX_DELAY_MS);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
