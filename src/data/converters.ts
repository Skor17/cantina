// Datos que llegan de la base → tipos de la app. Un documento incompleto o raro se descarta
// en vez de romper la pantalla (las reglas ya validan, esto es una segunda red).
import type { DocumentData } from 'firebase/firestore';
import { DEFAULT_CATEGORY } from '../domain/categories';
import type { DaySummary } from '../domain/reports';
import type { Cantina, Faltante, Gasto, Lugar, Order, OrderItem, PayMethod, Payment, Product, Role, StockDay } from '../domain/types';

const str = (v: unknown, def = '') => (typeof v === 'string' ? v : def);
const num = (v: unknown, def = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : def);
const optNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const optStr = (v: unknown) => (typeof v === 'string' ? v : undefined);
const ROLES: Role[] = ['equipo', 'coordinacion', 'caja', 'admin'];
const METHODS: PayMethod[] = ['efectivo', 'transferencia', 'mp', 'cuenta'];
const LUGARES: Lugar[] = ['mesa', 'caja', 'retirar'];

export function toCantina(id: string, d: DocumentData | undefined): Cantina | null {
  if (!d || typeof d.name !== 'string') return null;
  return {
    id, name: d.name, ownerUid: str(d.ownerUid), goal: num(d.goal), alias: str(d.alias),
    kitchenScreen: d.kitchenScreen !== false, whatsapp: str(d.whatsapp).replace(/\D/g, ''), practice: d.practice === true,
    // en el Poli la plata entra solo por la caja: si la cantina no lo dice, es así
    cobraCaja: d.cobraCaja !== false, coordina: d.coordina === true,
    ...(Array.isArray(d.catOrder) ? { catOrder: d.catOrder.filter((c: unknown): c is string => typeof c === 'string').slice(0, 200) } : {}),
    createdAt: num(d.createdAt),
  };
}

export function toStaff(id: string, d: DocumentData) {
  if (typeof d.name !== 'string' || !d.name || !ROLES.includes(d.role)) return null;
  return { id, name: d.name, role: d.role as Role, letter: str(d.letter, '?') || '?', active: d.active === true };
}

export function toProduct(id: string, d: DocumentData): Product | null {
  if (typeof d.name !== 'string' || !d.name || typeof d.price !== 'number') return null;
  return {
    id,
    name: d.name,
    ...(typeof d.desc === 'string' && d.desc ? { desc: d.desc.slice(0, 120) } : {}),
    price: num(d.price),
    cat: str(d.cat) || DEFAULT_CATEGORY,
    station: d.station === 'directo' ? 'directo' : 'cocina',
    stock: d.stock === true,
    out: d.out === true,
    active: d.active !== false,
    ...(typeof d.orden === 'number' && Number.isFinite(d.orden) ? { orden: d.orden } : {}),
  };
}

function toItem(v: unknown): OrderItem | null {
  if (!v || typeof v !== 'object') return null;
  const i = v as Record<string, unknown>;
  if (typeof i.name !== 'string' || !i.name) return null;
  // lo que se muestra y se suma sale de acá: valores razonables aunque el documento venga manipulado
  return {
    pid: str(i.pid).slice(0, 64),
    name: i.name.slice(0, 60),
    price: Math.min(10_000_000, Math.max(0, Math.round(num(i.price)))),
    qty: Math.min(999, Math.max(0, Math.round(num(i.qty)))),
    cat: str(i.cat).slice(0, 40) || DEFAULT_CATEGORY,
    station: i.station === 'directo' ? 'directo' : 'cocina',
    note: str(i.note).slice(0, 80),
  };
}

export function toOrder(id: string, d: DocumentData): Order | null {
  if (typeof d.jornada !== 'string' || typeof d.sentAt !== 'number' || !Array.isArray(d.items)) return null;
  const items = d.items.map(toItem).filter((i): i is OrderItem => i !== null);
  if (!items.length) return null;
  const mesa = typeof d.mesa === 'number' ? d.mesa : null;
  const cliente = typeof d.cliente === 'string' ? d.cliente : null;
  const lugar: Lugar = LUGARES.includes(d.lugar) ? d.lugar : mesa !== null ? 'mesa' : 'caja';
  return {
    id,
    jornada: d.jornada,
    code: str(d.code, '?'),
    seq: num(d.seq),
    lugar,
    mesa,
    cliente,
    note: str(d.note).slice(0, 120),
    items,
    // el total se calcula de los ítems: si alguien escribió otro total a mano, no cuenta
    total: items.reduce((s, i) => s + i.price * i.qty, 0),
    kitchen: d.kitchen !== false,
    by: str(d.by),
    byName: str(d.byName, '(sin nombre)'),
    sentAt: d.sentAt,
    coordAt: optNum(d.coordAt),
    prepAt: optNum(d.prepAt),
    readyAt: optNum(d.readyAt),
    deliveredAt: optNum(d.deliveredAt),
    deliveredBy: optStr(d.deliveredBy),
    deliveredTo: d.deliveredTo === 'mozo' || d.deliveredTo === 'mesa' || d.deliveredTo === 'cliente' ? d.deliveredTo : undefined,
    envio: optStr(d.envio)?.slice(0, 120),
    tel: optStr(d.tel)?.slice(0, 25),
    voidedAt: optNum(d.voidedAt),
    voidReason: optStr(d.voidReason),
    voidedBy: optStr(d.voidedBy),
    done: d.done === true,
    closedAt: optNum(d.closedAt) ?? null,
    closedBy: optStr(d.closedBy),
    billAt: optNum(d.billAt),
    practice: d.practice === true ? true : undefined,
  };
}

export function toPayment(id: string, d: DocumentData): Payment | null {
  if (!Array.isArray(d.orderIds) || typeof d.amount !== 'number' || !METHODS.includes(d.method)) return null;
  return {
    id,
    jornada: str(d.jornada),
    orderIds: d.orderIds.filter((x: unknown): x is string => typeof x === 'string'),
    label: str(d.label, '—'),
    lugar: LUGARES.includes(d.lugar) ? d.lugar : 'mesa',
    amount: d.amount,
    method: d.method,
    received: optNum(d.received),
    deudor: optStr(d.deudor),
    tel: optStr(d.tel),
    deuda: optStr(d.deuda),
    by: str(d.by),
    byName: str(d.byName, '(sin nombre)'),
    at: num(d.at),
    voidedAt: optNum(d.voidedAt),
    voidedBy: optStr(d.voidedBy),
    verifiedAt: optNum(d.verifiedAt),
    verifiedBy: optStr(d.verifiedBy),
    aRendir: d.aRendir === true ? true : undefined,
    rendidoAt: optNum(d.rendidoAt),
    rendidoBy: optStr(d.rendidoBy),
    practice: d.practice === true ? true : undefined,
  };
}

export function toGasto(id: string, d: DocumentData): Gasto | null {
  if (typeof d.concepto !== 'string' || typeof d.monto !== 'number') return null;
  return {
    id,
    jornada: str(d.jornada),
    concepto: d.concepto,
    monto: d.monto,
    deCaja: d.deCaja === true,
    by: str(d.by),
    byName: str(d.byName),
    at: num(d.at),
    voidedAt: optNum(d.voidedAt),
    voidedBy: optStr(d.voidedBy),
    practice: d.practice === true ? true : undefined,
  };
}

export function toStockDay(jornada: string, d: DocumentData | undefined): StockDay | null {
  if (!d || typeof d.items !== 'object' || d.items === null) return null;
  const items: Record<string, number> = {};
  for (const [pid, v] of Object.entries(d.items as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v)) items[pid] = v;
  return { jornada, items, updatedAt: num(d.updatedAt) };
}

export function toFaltante(id: string, d: DocumentData): Faltante | null {
  if (typeof d.text !== 'string' || !d.text) return null;
  return { id, text: d.text, by: str(d.by), byName: str(d.byName), at: num(d.at), resolvedAt: optNum(d.resolvedAt), resolvedBy: optStr(d.resolvedBy) };
}

/** Datos del cierre de caja guardados junto con el resumen. */
export interface Cierre {
  fondo: number;
  contado: number;
  esperado: number;
  by: string;
  byName: string;
  at: number;
}

export type Resumen = DaySummary & { cierre?: Cierre; updatedAt: number };

const numArray = (v: unknown, len: number) => Array.from({ length: len }, (_, i) => num(Array.isArray(v) ? v[i] : 0));
const arr = <T,>(v: unknown, f: (x: Record<string, unknown>) => T): T[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object').map(f) : [];

export function toResumen(id: string, d: DocumentData): Resumen | null {
  if (typeof d.vendido !== 'number') return null;
  const medio = (d.porMedio ?? {}) as Record<string, unknown>;
  const lugar = (d.porLugar ?? {}) as Record<string, unknown>;
  const cierre = d.cierre && typeof d.cierre === 'object' ? (d.cierre as Record<string, unknown>) : null;
  return {
    jornada: str(d.jornada, id),
    pedidos: num(d.pedidos),
    anulados: num(d.anulados),
    cuentas: num(d.cuentas),
    vendido: num(d.vendido),
    cobrado: num(d.cobrado),
    cobrosDeuda: num(d.cobrosDeuda),
    otrosDias: num(d.otrosDias),
    extras: num(d.extras),
    porCobrar: num(d.porCobrar),
    ticketPromedio: num(d.ticketPromedio),
    gastos: num(d.gastos),
    gastosCaja: num(d.gastosCaja),
    ganancia: typeof d.ganancia === 'number' ? d.ganancia : num(d.cobrado) - num(d.gastos),
    porMedio: { efectivo: num(medio.efectivo), transferencia: num(medio.transferencia), mp: num(medio.mp), cuenta: num(medio.cuenta) },
    porLugar: { mesa: num(lugar.mesa), caja: num(lugar.caja), retirar: num(lugar.retirar) },
    porHora: numArray(d.porHora, 24),
    porPersona: arr(d.porPersona, (p) => ({
      staffId: str(p.staffId), name: str(p.name), pedidos: num(p.pedidos), vendido: num(p.vendido),
      efectivo: num(p.efectivo), transferencia: num(p.transferencia), mp: num(p.mp), cuenta: num(p.cuenta),
    })),
    porProducto: arr(d.porProducto, (p) => ({ pid: str(p.pid), name: str(p.name), qty: num(p.qty), total: num(p.total) })),
    porMesa: arr(d.porMesa, (m) => ({ mesa: num(m.mesa), pedidos: num(m.pedidos), total: num(m.total) })),
    cierre: cierre
      ? { fondo: num(cierre.fondo), contado: num(cierre.contado), esperado: num(cierre.esperado), by: str(cierre.by), byName: str(cierre.byName), at: num(cierre.at) }
      : undefined,
    updatedAt: num(d.updatedAt),
  };
}
