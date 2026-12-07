import { describe, expect, it } from 'vitest';
import { isFriday, isValidStoreDate, weekEndOf, weekStartOf } from '../utils/report-week.util.js';

describe('report-week.util (semana de sábado a viernes)', () => {
  it('reconoce el viernes que cierra la semana', () => {
    expect(isFriday('2026-12-04')).toBe(true);
    expect(isFriday('2026-12-03')).toBe(false);
    expect(isFriday('2026-02-30')).toBe(false);
    expect(isFriday('04-12-2026')).toBe(false);
  });

  it('la semana empieza el sábado anterior', () => {
    expect(weekStartOf('2026-12-04')).toBe('2026-11-28');
    expect(weekStartOf('2027-01-01')).toBe('2026-12-26');
  });

  it('cualquier día cae en la semana de su próximo viernes (o el mismo viernes)', () => {
    expect(weekEndOf('2026-11-28')).toBe('2026-12-04'); // sábado
    expect(weekEndOf('2026-12-03')).toBe('2026-12-04'); // jueves
    expect(weekEndOf('2026-12-04')).toBe('2026-12-04'); // viernes
    expect(weekEndOf('2026-12-05')).toBe('2026-12-11'); // sábado siguiente
  });

  it('valida fechas reales', () => {
    expect(isValidStoreDate('2028-02-29')).toBe(true);
    expect(isValidStoreDate('2026-02-29')).toBe(false);
  });
});
