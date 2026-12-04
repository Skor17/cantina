// Hora corregida con la del servidor. Si el reloj de un celular está mal, los pedidos se ordenarían
// mal y la jornada podría ser otra. Se compara con el encabezado Date de la respuesta del sitio
// (Cloudflare) y se guarda la diferencia para usarla también sin señal.
import { readJSON, writeJSON } from './storage';

const KEY = 'cantina-clock-offset';
/** Diferencias menores se ignoran: el encabezado Date tiene resolución de 1 segundo. */
const IGNORE_BELOW_MS = 30_000;
export const SKEW_WARNING_MS = 120_000;

let offset = readJSON<number>(KEY, 0);

export const now = () => Date.now() + offset;
export const clockOffset = () => offset;

export async function syncClock(): Promise<number | null> {
  try {
    const t0 = Date.now();
    const res = await fetch(`/?_clock=${t0}`, { method: 'HEAD', cache: 'no-store' });
    const t1 = Date.now();
    const header = res.headers.get('date');
    if (!header) return null;
    const server = Date.parse(header) + 500; // mitad del segundo informado
    const measured = server - (t0 + t1) / 2;
    offset = Math.abs(measured) < IGNORE_BELOW_MS ? 0 : Math.round(measured);
    writeJSON(KEY, offset);
    return offset;
  } catch {
    return null; // sin señal: se sigue usando la última diferencia conocida
  }
}
