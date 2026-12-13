// Resumen de una jornada (se guarda al cerrar la caja) y suma de varias jornadas (semana, mes,
// temporada). Todo se calcula a partir de los pedidos y cobros: no hay totales cargados a mano.
import { TZ_OFFSET_H } from './jornada';
import { paidByOrder, remainingFor } from './payments';
import type { Gasto, Lugar, Order, PayMethod, Payment } from './types';

/** Categoría de los ingresos que no son de la carta (pileta y otros): se cargan desde la caja. */
export const EXTRA_CAT = 'Ingresos extra';

/** Por persona: lo que vendió (pedidos que tomó) y lo que cobró por medio de pago (lo que tiene que rendir). */
export interface PersonSummary {
  staffId: string;
  name: string;
  pedidos: number;
  vendido: number;
  efectivo: number;
  transferencia: number;
  mp: number;
  /** Lo que dejó anotado a cuenta (no es plata). */
  cuenta: number;
}

export interface ProductSummary {
  pid: string;
  name: string;
  qty: number;
  total: number;
}

export interface MesaSummary {
  mesa: number;
  pedidos: number;
  total: number;
}

export interface DaySummary {
  jornada: string;
  pedidos: number;
  anulados: number;
  /** Cuentas cobradas (mesas cerradas, ventas en caja y pedidos para retirar). */
  cuentas: number;
  vendido: number;
  /** Plata que entró: efectivo + transferencias (también lo que se cobró de deudas). "A cuenta" no es plata. */
  cobrado: number;
  /** De lo cobrado, cuánto fue para pagar deudas anotadas otros días u hoy. */
  cobrosDeuda: number;
  /**
   * De los cobros de esta jornada (que no son de deudas, con cualquier medio, "a cuenta" incluido), lo que
   * corresponde a pedidos de OTRO día (ej. un encargue pedido ayer y cobrado hoy). No es venta de hoy.
   */
  otrosDias: number;
  /** Pileta y otros ingresos que no son de la carta (ya incluidos en vendido). */
  extras: number;
  porCobrar: number;
  ticketPromedio: number;
  /** Gastos de la jornada (compras). */
  gastos: number;
  /** Gastos pagados con plata de la caja (se descuentan del efectivo esperado al cerrar). */
  gastosCaja: number;
  /** Ganancia real: cobrado − gastos. */
  ganancia: number;
  /** Plata por medio de pago (con los cobros de deudas) y, en "cuenta", lo nuevo que quedó anotado. */
  porMedio: Record<PayMethod, number>;
  /** Vendido según cómo: mesas, venta en caja, para retirar. */
  porLugar: Record<Lugar, number>;
  /** Vendido por hora del día (hora argentina, índice 0–23). */
  porHora: number[];
  porPersona: PersonSummary[];
  porProducto: ProductSummary[];
  porMesa: MesaSummary[];
}

/**
 * La parte de los cobros (activos, sin deudas) que cubre pedidos que no están en `orders` (de otros días).
 * Si un cobro cubre pedidos de hoy y de otros días, los de hoy se llevan primero lo que deben.
 */
function paidForOtherDays(orders: Pick<Order, 'id' | 'total'>[], activePays: Payment[]): number {
  const totals = new Map(orders.map((o) => [o.id, o.total]));
  const paid = new Map<string, number>();
  let otros = 0;
  for (const p of activePays) {
    if (p.voidedAt || p.deuda) continue;
    let left = p.amount;
    let lastKnown: string | null = null;
    let hasOther = false;
    for (const id of p.orderIds) {
      if (!totals.has(id)) {
        hasOther = true;
        continue;
      }
      lastKnown = id;
      const owed = Math.max(0, (totals.get(id) ?? 0) - (paid.get(id) ?? 0));
      const part = Math.min(left, owed);
      paid.set(id, (paid.get(id) ?? 0) + part);
      left -= part;
    }
    if (hasOther) otros += left;
    else if (lastKnown) paid.set(lastKnown, (paid.get(lastKnown) ?? 0) + left); // sobra: queda en el último de hoy
  }
  return otros;
}

const emptyMedio =(): Record<PayMethod, number> => ({ efectivo: 0, transferencia: 0, mp: 0, cuenta: 0 });
const MEDIOS: PayMethod[] = ['efectivo', 'transferencia', 'mp', 'cuenta'];
const emptyLugar = (): Record<Lugar, number> => ({ mesa: 0, caja: 0, retirar: 0 });
const hourOf = (ms: number) => new Date(ms + TZ_OFFSET_H * 3_600_000).getUTCHours();

/**
 * Resumen de una jornada. Lo real y lo cargado en modo práctica nunca se mezclan: por defecto resume solo
 * lo real; con `practice` resume solo lo de práctica (para aprender a usar la caja).
 */
export function summarizeDay(jornada: string, allOrders: Order[], allPayments: Payment[], allGastos: Gasto[] = [], practice = false): DaySummary {
  const same = (x: { practice?: boolean }) => (x.practice === true) === practice;
  const orders = allOrders.filter(same);
  const payments = allPayments.filter(same);
  const gastosList = allGastos.filter((g) => same(g) && !g.voidedAt);
  const valid = orders.filter((o) => !o.voidedAt);
  const activePays = payments.filter((p) => !p.voidedAt);
  const paid = paidByOrder(orders, activePays);

  const people = new Map<string, PersonSummary>();
  const person = (id: string, name: string) => {
    let s = people.get(id);
    if (!s) people.set(id, (s = { staffId: id, name, pedidos: 0, vendido: 0, efectivo: 0, transferencia: 0, mp: 0, cuenta: 0 }));
    return s;
  };
  const products = new Map<string, ProductSummary>();
  const mesas = new Map<number, MesaSummary>();
  const porLugar = emptyLugar();
  const porHora = Array<number>(24).fill(0);

  let vendido = 0;
  let extras = 0;
  for (const o of valid) {
    vendido += o.total;
    for (const i of o.items) if (i.cat === EXTRA_CAT) extras += i.qty * i.price;
    porLugar[o.lugar] += o.total;
    porHora[hourOf(o.sentAt)]! += o.total;
    const s = person(o.by, o.byName);
    s.pedidos += 1;
    s.vendido += o.total;
    for (const i of o.items) {
      const key = i.pid || i.name;
      const p = products.get(key) ?? { pid: i.pid, name: i.name, qty: 0, total: 0 };
      p.qty += i.qty;
      p.total += i.qty * i.price;
      products.set(key, p);
    }
    if (o.lugar === 'mesa' && o.mesa !== null) {
      const m = mesas.get(o.mesa) ?? { mesa: o.mesa, pedidos: 0, total: 0 };
      m.pedidos += 1;
      m.total += o.total;
      mesas.set(o.mesa, m);
    }
  }

  const porMedio = emptyMedio();
  let cobrado = 0;
  let cobrosDeuda = 0;
  const closures = new Set<string>();
  for (const p of activePays) {
    porMedio[p.method] += p.amount;
    person(p.by, p.byName)[p.method] += p.amount;
    if (p.method !== 'cuenta') cobrado += p.amount;
    if (p.deuda) cobrosDeuda += p.amount;
    else closures.add([...p.orderIds].sort().join(','));
  }

  const otrosDias = paidForOtherDays(orders, activePays);
  const porCobrar = valid.reduce((s, o) => s + remainingFor(o, paid), 0);
  const gastos = gastosList.reduce((s, g) => s + g.monto, 0);
  const deVentas = cobrado - cobrosDeuda + porMedio.cuenta - otrosDias;
  return {
    jornada,
    pedidos: valid.length,
    anulados: orders.length - valid.length,
    cuentas: closures.size,
    vendido,
    cobrado,
    cobrosDeuda,
    otrosDias,
    extras,
    porCobrar,
    ticketPromedio: closures.size ? Math.round(deVentas / closures.size) : 0,
    gastos,
    gastosCaja: gastosList.filter((g) => g.deCaja).reduce((s, g) => s + g.monto, 0),
    ganancia: cobrado - gastos,
    porMedio,
    porLugar,
    porHora,
    porPersona: [...people.values()].sort((a, b) => b.vendido - a.vendido || a.name.localeCompare(b.name, 'es')),
    porProducto: [...products.values()].sort((a, b) => b.qty - a.qty || b.total - a.total),
    porMesa: [...mesas.values()].sort((a, b) => a.mesa - b.mesa),
  };
}

/** Transferencias y cobros por Mercado Pago que la caja todavía no vio acreditados. */
export function unverifiedPayments(payments: Payment[], practice = false): Payment[] {
  return payments.filter((p) => (p.practice === true) === practice && !p.voidedAt && (p.method === 'transferencia' || p.method === 'mp') && !p.verifiedAt);
}

/** Efectivo que cobró un mozo (fuera de la caja) y todavía no le rindió a la caja. */
export function pendingCash(payments: Payment[], practice = false): Payment[] {
  return payments.filter((p) => (p.practice === true) === practice && !p.voidedAt && p.aRendir === true && p.method === 'efectivo' && !p.rendidoAt);
}

export interface CashByPerson {
  staffId: string;
  name: string;
  total: number;
  payments: Payment[];
}

/** El efectivo pendiente de rendir, agrupado por quien lo cobró (el que más debe primero). */
export function cashByPerson(pending: Payment[]): CashByPerson[] {
  const map = new Map<string, CashByPerson>();
  for (const p of [...pending].sort((a, b) => a.at - b.at)) {
    const g = map.get(p.by) ?? { staffId: p.by, name: p.byName, total: 0, payments: [] };
    g.total += p.amount;
    g.payments.push(p);
    map.set(p.by, g);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'es'));
}

/**
 * Control de Administración: lo vendido (artículos) tiene que coincidir con la caja.
 * Vendido = cobrado por ventas (sin cobros de deudas) + anotado a cuenta − lo cobrado de pedidos de otros
 * días (encargues) + lo que falta cobrar. Devuelve la diferencia (0 = coincide). Anular un pedido ya
 * cobrado anula también su cobro, y anular un cobro deja la mesa para cobrar de nuevo: así no quedan
 * diferencias falsas.
 */
export function controlDiff(s: Pick<DaySummary, 'vendido' | 'cobrado' | 'cobrosDeuda' | 'porMedio' | 'porCobrar'> & { otrosDias?: number }): number {
  return s.vendido - (s.cobrado - s.cobrosDeuda + s.porMedio.cuenta - (s.otrosDias ?? 0) + s.porCobrar);
}

/** Pedidos con plata pendiente (mesas abiertas o cobradas de menos). */
export function unpaidOrders(orders: Order[], payments: Payment[]): Array<{ order: Order; falta: number }> {
  const paid = paidByOrder(orders, payments);
  return orders
    .filter((o) => !o.voidedAt)
    .map((order) => ({ order, falta: remainingFor(order, paid) }))
    .filter((x) => x.falta > 0)
    .sort((a, b) => a.order.sentAt - b.order.sentAt);
}

export interface RangeSummary extends Omit<DaySummary, 'jornada'> {
  dias: Array<{ jornada: string; vendido: number; cobrado: number; ganancia: number; pedidos: number }>;
}

/** Suma de varias jornadas: totales, productos, personas y mesas combinados. */
export function aggregate(days: DaySummary[]): RangeSummary {
  const sorted = [...days].sort((a, b) => a.jornada.localeCompare(b.jornada));
  const porMedio = emptyMedio();
  const porLugar = emptyLugar();
  const porHora = Array<number>(24).fill(0);
  const people = new Map<string, PersonSummary>();
  const products = new Map<string, ProductSummary>();
  const mesas = new Map<number, MesaSummary>();
  let pedidos = 0, anulados = 0, cuentas = 0, vendido = 0, cobrado = 0, cobrosDeuda = 0, otrosDias = 0, extras = 0, porCobrar = 0, gastos = 0, gastosCaja = 0;

  for (const d of sorted) {
    pedidos += d.pedidos;
    anulados += d.anulados;
    cuentas += d.cuentas;
    vendido += d.vendido;
    cobrado += d.cobrado;
    cobrosDeuda += d.cobrosDeuda;
    otrosDias += d.otrosDias ?? 0;
    extras += d.extras;
    porCobrar += d.porCobrar;
    gastos += d.gastos;
    gastosCaja += d.gastosCaja;
    for (const m of MEDIOS) porMedio[m] += d.porMedio[m];
    for (const l of ['mesa', 'caja', 'retirar'] as const) porLugar[l] += d.porLugar[l];
    d.porHora.forEach((v, h) => (porHora[h]! += v));
    for (const p of d.porPersona) {
      const s = people.get(p.staffId) ?? { ...p, pedidos: 0, vendido: 0, efectivo: 0, transferencia: 0, mp: 0, cuenta: 0 };
      s.pedidos += p.pedidos;
      s.vendido += p.vendido;
      s.efectivo += p.efectivo;
      s.transferencia += p.transferencia;
      s.mp += p.mp;
      s.cuenta += p.cuenta;
      people.set(p.staffId, s);
    }
    for (const p of d.porProducto) {
      const key = p.pid || p.name;
      const s = products.get(key) ?? { ...p, qty: 0, total: 0 };
      s.qty += p.qty;
      s.total += p.total;
      products.set(key, s);
    }
    for (const m of d.porMesa) {
      const s = mesas.get(m.mesa) ?? { mesa: m.mesa, pedidos: 0, total: 0 };
      s.pedidos += m.pedidos;
      s.total += m.total;
      mesas.set(m.mesa, s);
    }
  }

  return {
    dias: sorted.map((d) => ({ jornada: d.jornada, vendido: d.vendido, cobrado: d.cobrado, ganancia: d.ganancia, pedidos: d.pedidos })),
    pedidos,
    anulados,
    cuentas,
    vendido,
    cobrado,
    cobrosDeuda,
    otrosDias,
    extras,
    porCobrar,
    ticketPromedio: cuentas ? Math.round((cobrado - cobrosDeuda + porMedio.cuenta - otrosDias) / cuentas) : 0,
    gastos,
    gastosCaja,
    ganancia: cobrado - gastos,
    porMedio,
    porLugar,
    porHora,
    porPersona: [...people.values()].sort((a, b) => b.vendido - a.vendido),
    porProducto: [...products.values()].sort((a, b) => b.qty - a.qty || b.total - a.total),
    porMesa: [...mesas.values()].sort((a, b) => a.mesa - b.mesa),
  };
}
