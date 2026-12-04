import { describe, expect, it } from 'vitest';
import {
  formatJornada, hhmm, isValidJornada, jornadaKey, jornadasBetween, minutesSince, monthStart, shiftJornada, shortJornada, weekStart,
} from './jornada';

// instantes en hora argentina (UTC−3)
const ar = (iso: string) => Date.parse(iso + '-03:00');

describe('jornada', () => {
  it('cambia a las 6 AM hora argentina, no a medianoche', () => {
    expect(jornadaKey(ar('2026-12-05T21:00:00'))).toBe('2026-12-05');
    expect(jornadaKey(ar('2026-12-06T01:30:00'))).toBe('2026-12-05'); // la noche sigue siendo del 5
    expect(jornadaKey(ar('2026-12-06T05:59:59'))).toBe('2026-12-05');
    expect(jornadaKey(ar('2026-12-06T06:00:00'))).toBe('2026-12-06');
  });

  it('cruza fin de mes y de año', () => {
    expect(jornadaKey(ar('2027-01-01T02:00:00'))).toBe('2026-12-31');
    expect(jornadaKey(ar('2027-03-01T03:00:00'))).toBe('2027-02-28');
  });

  it('valida fechas reales', () => {
    expect(isValidJornada('2026-12-03')).toBe(true);
    expect(isValidJornada('2026-02-31')).toBe(false);
    expect(isValidJornada('03/12/2026')).toBe(false);
  });

  it('formatea fecha y hora argentina', () => {
    expect(formatJornada('2026-12-03')).toBe('03/12/2026');
    expect(hhmm(ar('2026-12-03T21:07:00'))).toBe('21:07');
    expect(hhmm(ar('2026-12-04T00:05:00'))).toBe('00:05');
  });

  it('rangos para los reportes: días, semana (desde el lunes) y mes', () => {
    expect(shiftJornada('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftJornada('2026-03-01', -1)).toBe('2026-02-28');
    expect(jornadasBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(weekStart('2026-12-05')).toBe('2026-11-30'); // sábado → lunes anterior
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
    expect(monthStart('2026-12-05')).toBe('2026-12-01');
    expect(shortJornada('2026-12-05')).toBe('sáb 5/12');
  });

  it('cuenta minutos sin negativos (relojes desfasados)', () => {
    const t = ar('2026-12-03T21:00:00');
    expect(minutesSince(t, t + 10.5 * 60_000)).toBe(10);
    expect(minutesSince(t, t - 60_000)).toBe(0);
  });
});
