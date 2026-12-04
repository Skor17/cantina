// Resumen de una jornada (se guarda al cerrar la caja) y suma de varias jornadas (semana, mes,
// temporada). Todo se calcula a partir de los pedidos y cobros: no hay totales cargados a mano.
import { TZ_OFFSET_H } from './jornada';
import { paidByOrder, remainingFor } from './payments';
import type { Gasto, Lugar, Order, PayMethod, Payment } from './types';

/** Por persona: lo que vendió (pedidos que tomó) y lo que cobró por medio de pago (lo que tiene que rendir). */
export interface PersonSummary {
  staffId: string;
  name: string;
  pedidos: number;
  vendido: number;
  efectivo: number;
  transferencia: number;
  mp: number;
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
  cobrado: number;
  porCobrar: number;
  ticketPromedio: number;
  /** Gastos de la jornada (compras). */
  gastos: number;
  /** Gastos pagados con plata de la caja (se descuentan del efectivo esperado al cerrar). */
  gastosCaja: number;
  /** Ganancia real: cobrado − gastos. */
  ganancia: number;
  porMedio: Record<PayMethod, number>;
  /** Vendido según cómo: mesas, venta en caja, para retirar. */
  porLugar: Record<Lugar, number>;
  /** Vendido por hora del día (hora argentina, índice 0–23). */
  porHora: number[];
  porPersona: PersonSummary[];
  porProducto: ProductSummary[];
  porMesa: MesaSummary[];
}

const emptyMedio = (): Record<PayMethod, number> => ({ efectivo: 0, transferencia: 0, mp: 0 });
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
    if (!s) people.set(id, (s = { staffId: id, name, pedidos: 0, vendido: 0, efectivo: 0, transferencia: 0, mp: 0 }));
    return s;
  };
  const products = new Map<string, ProductSummary>();
  const mesas = new Map<number, MesaSummary>();
  const porLugar = emptyLugar();
  const porHora = Array<number>(24).fill(0);

  let vendido = 0;
  for (const o of valid) {
    vendido += o.total;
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
  const closures = new Set<string>();
  for (const p of activePays) {
    cobrado += p.amount;
    porMedio[p.method] += p.amount;
    person(p.by, p.byName)[p.method] += p.amount;
    closures.add([...p.orderIds].sort().join(','));
  }

  const porCobrar = valid.reduce((s, o) => s + remainingFor(o, paid), 0);
  const gastos = gastosList.reduce((s, g) => s + g.monto, 0);
  return {
    jornada,
    pedidos: valid.length,
    anulados: orders.length - valid.length,
    cuentas: closures.size,
    vendido,
    cobrado,
    porCobrar,
    ticketPromedio: closures.size ? Math.round(cobrado / closures.size) : 0,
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
  return payments.filter((p) => (p.practice === true) === practice && !p.voidedAt && p.method !== 'efectivo' && !p.verifiedAt);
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
  let pedidos = 0, anulados = 0, cuentas = 0, vendido = 0, cobrado = 0, porCobrar = 0, gastos = 0, gastosCaja = 0;

  for (const d of sorted) {
    pedidos += d.pedidos;
    anulados += d.anulados;
    cuentas += d.cuentas;
    vendido += d.vendido;
    cobrado += d.cobrado;
    porCobrar += d.porCobrar;
    gastos += d.gastos;
    gastosCaja += d.gastosCaja;
    for (const m of ['efectivo', 'transferencia', 'mp'] as const) porMedio[m] += d.porMedio[m];
    for (const l of ['mesa', 'caja', 'retirar'] as const) porLugar[l] += d.porLugar[l];
    d.porHora.forEach((v, h) => (porHora[h]! += v));
    for (const p of d.porPersona) {
      const s = people.get(p.staffId) ?? { ...p, pedidos: 0, vendido: 0, efectivo: 0, transferencia: 0, mp: 0 };
      s.pedidos += p.pedidos;
      s.vendido += p.vendido;
      s.efectivo += p.efectivo;
      s.transferencia += p.transferencia;
      s.mp += p.mp;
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
    porCobrar,
    ticketPromedio: cuentas ? Math.round(cobrado / cuentas) : 0,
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
