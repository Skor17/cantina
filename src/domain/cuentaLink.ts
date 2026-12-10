// La cuenta de una mesa para mostrarla al cliente: va entera dentro del link (no se guarda en ningún lado),
// así se puede ver en el celular del cliente escaneando un QR, sin login y sin señal del equipo.
// Todo lo que viene en el link se trata como dato no confiable y se valida antes de mostrarlo.
import { fromBase64Url, toBase64Url } from './pedidoLink';

export interface CuentaLink {
  cantina: string;
  /** "Mesa 5" */
  label: string;
  /** Cuándo se armó la cuenta (ms). */
  at: number;
  lines: Array<{ name: string; qty: number; price: number }>;
  /** Lo ya pagado de esa cuenta. */
  paid: number;
}

const MAX_LINES = 60;
const MAX_PAYLOAD = 8000;
const MAX_MONEY = 10_000_000;

// eslint-disable-next-line no-control-regex
const clean = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, max);
const int = (n: unknown, min: number, max: number): number | null =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max ? n : null;

export function encodeCuenta(c: CuentaLink): string {
  return toBase64Url(
    JSON.stringify({
      c: clean(c.cantina, 60),
      l: clean(c.label, 60),
      t: Math.round(c.at),
      i: c.lines.slice(0, MAX_LINES).map((x) => [clean(x.name, 60), x.qty, x.price]),
      p: Math.max(0, Math.round(c.paid)),
    }),
  );
}

/** Lee la cuenta del link. Cualquier cosa rara (formato, tamaños, números) devuelve null. */
export function decodeCuenta(payload: string): CuentaLink | null {
  if (!payload || payload.length > MAX_PAYLOAD || !/^[A-Za-z0-9_-]+$/.test(payload)) return null;
  try {
    const d = JSON.parse(fromBase64Url(payload)) as unknown;
    if (!d || typeof d !== 'object') return null;
    const { c, l, t, i, p } = d as Record<string, unknown>;
    if (typeof c !== 'string' || typeof l !== 'string' || !Array.isArray(i) || i.length < 1 || i.length > MAX_LINES) return null;
    const at = int(t, 0, 8.64e15);
    const paid = p === undefined ? 0 : int(p, 0, MAX_MONEY * 1000);
    if (at === null || paid === null) return null;
    const lines: CuentaLink['lines'] = [];
    for (const x of i) {
      if (!Array.isArray(x) || x.length !== 3 || typeof x[0] !== 'string') return null;
      const name = clean(x[0], 60);
      const qty = int(x[1], 1, 999);
      const price = int(x[2], 0, MAX_MONEY);
      if (!name || qty === null || price === null) return null;
      lines.push({ name, qty, price });
    }
    return { cantina: clean(c, 60), label: clean(l, 60), at, lines, paid };
  } catch {
    return null;
  }
}

/** `#/cuenta/<datos>` (link del QR de la cuenta) */
export function parseCuentaHash(hash: string): { raw: string } | null {
  const m = /^#\/cuenta\/([A-Za-z0-9_-]{1,8000})$/.exec(hash);
  return m ? { raw: m[1]! } : null;
}

export function cuentaUrl(origin: string, c: CuentaLink): string {
  return `${origin}/#/cuenta/${encodeCuenta(c)}`;
}
