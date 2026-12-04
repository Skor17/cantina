// Pedido de cliente que llegó por WhatsApp y se abrió en el celular de la caja: se guarda acá hasta que
// la pantalla "Vender" lo carga (para que la caja lo revise y lo guarde).
import type { PedidoLink } from '../domain/pedidoLink';
import { readJSON, writeJSON } from './storage';

const KEY = 'cantina-import';
export const IMPORT_EVENT = 'cantina-import';

export function stashImport(cid: string, pedido: PedidoLink): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ cid, pedido }));
  } catch {
    /* sin almacenamiento: no pasa nada grave, se pierde la carga automática */
  }
  window.dispatchEvent(new Event(IMPORT_EVENT));
}

/** Devuelve (y borra) el pedido pendiente de esta cantina, si hay. */
export function takeImport(cid: string): PedidoLink | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { cid?: string; pedido?: PedidoLink };
    if (data.cid !== cid || !data.pedido) return null;
    sessionStorage.removeItem(KEY);
    return data.pedido;
  } catch {
    return null;
  }
}

const SEEN = 'cantina-pedidos-cargados';
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7).toString(36);

/**
 * Anota que este pedido se cargó en la caja. Si ya se había cargado antes (por ejemplo, se tocó dos veces el
 * mismo link), devuelve cuándo, para avisar antes de guardarlo repetido.
 */
export function markImported(cid: string, pedido: PedidoLink, at: number): number | null {
  const key = hash(`${cid}|${JSON.stringify(pedido)}`);
  const seen = readJSON<Array<[string, number]>>(SEEN, []);
  const before = seen.find(([k]) => k === key)?.[1] ?? null;
  writeJSON(SEEN, [[key, at], ...seen.filter(([k]) => k !== key)].slice(0, 50));
  return before;
}

export function hasImport(cid: string): boolean {
  try {
    const raw = sessionStorage.getItem(KEY);
    return !!raw && (JSON.parse(raw) as { cid?: string }).cid === cid;
  } catch {
    return false;
  }
}
