import { describe, expect, it } from 'vitest';
import { ConcurrencyLimiter, retryDelayMs } from '../utils/odoo-request-limiter.util.js';

describe('ConcurrencyLimiter', () => {
  it('nunca corre más tareas a la vez que el límite y las termina todas', async () => {
    const limiter = new ConcurrencyLimiter(2);
    let active = 0;
    let peak = 0;
    const task = async (value: number) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return value;
    };
    const results = await Promise.all([1, 2, 3, 4, 5].map((value) => limiter.run(() => task(value))));
    expect(results).toEqual([1, 2, 3, 4, 5]);
    expect(peak).toBe(2);
  });

  it('libera el turno aunque la tarea falle', async () => {
    const limiter = new ConcurrencyLimiter(1);
    await expect(limiter.run(() => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await expect(limiter.run(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});

describe('retryDelayMs', () => {
  it('respeta Retry-After (con tope) y si no, espera cada vez más', () => {
    expect(retryDelayMs(0, '2')).toBe(2000);
    expect(retryDelayMs(0, '120')).toBe(8000);
    expect(retryDelayMs(0, null, () => 0)).toBe(600);
    expect(retryDelayMs(1, undefined, () => 0)).toBe(1200);
    expect(retryDelayMs(2, 'no-es-numero', () => 0)).toBe(2400);
  });
});
