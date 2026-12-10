// Pedidos de clientes por WhatsApp. El cliente arma su pedido en el menú público y lo manda por WhatsApp:
// el mensaje se lee normal y trae un link que, abierto en el celular de la caja, carga el pedido solo.
// Todo lo que viene en el link se trata como dato no confiable: se valida contra el menú real y la caja
// lo revisa antes de guardarlo.
import { money } from './money';

export interface PedidoLink {
  name: string;
  items: Array<{ id: string; qty: number }>;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_LINES = 40;
const MAX_QTY = 50;

export function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodePedido(p: PedidoLink): string {
  return toBase64Url(JSON.stringify({ n: p.name.slice(0, 40), i: p.items.slice(0, MAX_LINES).map((x) => [x.id, x.qty]) }));
}

/** Lee el pedido del link. Cualquier cosa rara (formato, ids, cantidades, tamaño) se descarta. */
export function decodePedido(payload: string): PedidoLink | null {
  if (!payload || payload.length > 4000 || !/^[A-Za-z0-9_-]+$/.test(payload)) return null;
  try {
    const data = JSON.parse(fromBase64Url(payload)) as unknown;
    if (!data || typeof data !== 'object') return null;
    const { n, i } = data as { n?: unknown; i?: unknown };
    if (!Array.isArray(i)) return null;
    const items = i
      .slice(0, MAX_LINES)
      .filter((x): x is [string, number] => Array.isArray(x) && typeof x[0] === 'string' && ID.test(x[0]) && Number.isInteger(x[1]))
      .map(([id, qty]) => ({ id, qty: Math.min(MAX_QTY, Math.max(1, qty)) }));
    if (!items.length) return null;
    const name = typeof n === 'string' ? n.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) : '';
    return { name, items };
  } catch {
    return null;
  }
}

/**
 * Busca el pedido en un texto pegado: el mensaje de WhatsApp completo o solo el link. Sirve cuando el link
 * no abre la app (en iPhone se abre en Safari, que no comparte la sesión con la app instalada).
 */
export function findPedidoInText(text: string): { cid: string; pedido: PedidoLink } | null {
  const m = /#\/pedido\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,4000}/.exec(text);
  return m ? parsePedidoHash(m[0]) : null;
}

/** `#/menu/<cantina>` (menú público para clientes) */
export function parseMenuHash(hash: string): { cid: string } | null {
  const m = /^#\/menu\/([A-Za-z0-9_-]{1,64})$/.exec(hash);
  return m ? { cid: m[1]! } : null;
}

/** `#/pedido/<cantina>/<pedido>` (link que llega por WhatsApp a la caja) */
export function parsePedidoHash(hash: string): { cid: string; pedido: PedidoLink } | null {
  const m = /^#\/pedido\/([A-Za-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,4000})$/.exec(hash);
  if (!m) return null;
  const pedido = decodePedido(m[2]!);
  return pedido ? { cid: m[1]!, pedido } : null;
}

/** Texto del WhatsApp que manda el cliente. */
export function pedidoMessage(input: {
  cantinaName: string;
  name: string;
  lines: Array<{ name: string; qty: number; price: number }>;
  link: string;
}): string {
  const total = input.lines.reduce((s, l) => s + l.qty * l.price, 0);
  return [
    `¡Hola! Quiero hacer un pedido para retirar en ${input.cantinaName}:`,
    ...input.lines.map((l) => `• ${l.qty}× ${l.name} (${money(l.qty * l.price)})`),
    `Total: ${money(total)}`,
    `A nombre de: ${input.name}`,
    '',
    `Para la caja (carga el pedido solo): ${input.link}`,
  ].join('\n');
}

/**
 * Número de WhatsApp argentino en el formato que usa wa.me (549 + característica + número, sin 0 ni 15).
 * Acepta "+54 9 11 2233-4455", "11 2233 4455", "5491122334455". Si no se puede interpretar, devuelve
 * los dígitos tal cual (en Ajustes hay un botón para probar el link).
 */
export function normalizeWhatsapp(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('54') && !d.startsWith('549')) d = `549${d.slice(2)}`;
  if (!d.startsWith('54')) {
    if (d.startsWith('0')) d = d.slice(1);
    if (d.length === 10) d = `549${d}`;
  }
  return d.slice(0, 15);
}
