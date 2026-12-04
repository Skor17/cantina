// "Jornada": el día de trabajo. Cambia a las 6 AM hora argentina, así los pedidos de la noche
// no se parten a medianoche, y todos los celulares usan la misma jornada aunque tengan mal
// configurada la zona horaria (la hora se corrige con la del servidor, ver src/lib/clock.ts).

/** Argentina: UTC−3 todo el año (no usa horario de verano). */
export const TZ_OFFSET_H = -3;
export const JORNADA_CUTOFF_H = 6;

const HOUR = 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** Jornada (AAAA-MM-DD) a la que pertenece un instante. */
export function jornadaKey(ms: number): string {
  const d = new Date(ms + (TZ_OFFSET_H - JORNADA_CUTOFF_H) * HOUR);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Fecha AAAA-MM-DD que existe de verdad (rechaza el 31 de febrero). */
export function isValidJornada(key: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** "2026-12-03" → "03/12/2026" */
export function formatJornada(key: string): string {
  return key.split('-').reverse().join('/');
}

/** Hora argentina "HH:MM" de un instante (sin depender de la zona horaria del celular). */
export function hhmm(ms: number): string {
  const d = new Date(ms + TZ_OFFSET_H * HOUR);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function minutesSince(ms: number, now: number): number {
  return Math.max(0, Math.floor((now - ms) / 60_000));
}

const DAY = 86_400_000;
const keyToUtc = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};
const utcToKey = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

/** La jornada `days` días antes (negativo) o después. */
export const shiftJornada = (key: string, days: number) => utcToKey(keyToUtc(key) + days * DAY);

/** Todas las jornadas entre dos fechas, inclusive (máximo un año, por las dudas). */
export function jornadasBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = keyToUtc(from), end = keyToUtc(to); t <= end && out.length < 366; t += DAY) out.push(utcToKey(t));
  return out;
}

/** Lunes de la semana de esa jornada. */
export const weekStart = (key: string) => shiftJornada(key, -((new Date(keyToUtc(key)).getUTCDay() + 6) % 7));
export const monthStart = (key: string) => `${key.slice(0, 7)}-01`;

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
/** "vie 5/12" */
export function shortJornada(key: string): string {
  const d = new Date(keyToUtc(key));
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}
