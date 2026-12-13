// Mesas abiertas ("cuentas"). No hay un documento "mesa": una mesa abierta es el conjunto de pedidos
// de esa mesa que todavía no se cobraron. Así dos mozos sumando pedidos a la misma mesa sin señal
// nunca generan una mesa duplicada, y al cerrarla se cobran todos juntos.
import { lugarLabel, orderStatus } from './orders';
import { paidByOrder, remainingFor } from './payments';
import type { Lugar, Order, Payment } from './types';
import { norm } from './categories';

export interface Tab {
  /** "mesa:5", "retirar:juan perez", "caja:<id del pedido>" */
  key: string;
  lugar: Lugar;
  mesa: number | null;
  cliente: string | null;
  /** Envío a domicilio (encargues): dirección y teléfono. */
  envio?: string;
  tel?: string;
  label: string;
  /** Pedidos abiertos de la mesa (sin anulados), del más viejo al más nuevo. */
  orders: Order[];
  total: number;
  paid: number;
  remaining: number;
  /** Quiénes tomaron pedidos en esta mesa. */
  waiters: Array<{ id: string; name: string }>;
  openedAt: number;
  /** Pedidos esperando cocina (nuevos o en preparación). */
  inKitchen: number;
  /** Pedidos listos para llevar a la mesa. */
  ready: number;
  /** Cuándo pidieron la cuenta (null = todavía no). */
  billAt: number | null;
}

export function tabKeyOf(o: Pick<Order, 'id' | 'lugar' | 'mesa' | 'cliente'>): string {
  if (o.lugar === 'mesa') return `mesa:${o.mesa}`;
  if (o.lugar === 'retirar') return `retirar:${norm(o.cliente ?? '').trim()}`;
  return `caja:${o.id}`;
}

export function tabLabel(t: Pick<Tab, 'lugar' | 'mesa' | 'cliente'> & { envio?: string }): string {
  if (t.lugar === 'mesa') return `Mesa ${t.mesa}`;
  if (t.lugar === 'retirar' && t.envio) return lugarLabel({ lugar: 'retirar', mesa: null, cliente: t.cliente, envio: t.envio });
  if (t.lugar === 'retirar') return `Para retirar · ${t.cliente ?? ''}`;
  return t.cliente ? `Caja · ${t.cliente}` : 'Venta en caja';
}

/** Mesas abiertas: pedidos sin cobrar agrupados por mesa / cliente. Mesas primero (por número), después para retirar. */
export function openTabs(orders: Order[], payments: Payment[]): Tab[] {
  const paid = paidByOrder(orders, payments);
  const tabs = new Map<string, Tab>();
  // pedidos ya cerrados cuyo cobro se anuló (ej. se cobró con el medio equivocado): vuelven a cobrarse
  const withVoidedPayment = new Set<string>();
  for (const p of payments) if (p.voidedAt && !p.deuda) for (const id of p.orderIds) withVoidedPayment.add(id);
  for (const o of orders) {
    if (o.voidedAt) continue;
    if (o.closedAt !== null && !(withVoidedPayment.has(o.id) && remainingFor(o, paid) > 0)) continue;
    const key = tabKeyOf(o);
    let t = tabs.get(key);
    if (!t) {
      t = {
        key, lugar: o.lugar, mesa: o.mesa, cliente: o.cliente, label: '', orders: [], total: 0, paid: 0, remaining: 0,
        waiters: [], openedAt: o.sentAt, inKitchen: 0, ready: 0, billAt: null,
      };
      t.label = tabLabel(t);
      tabs.set(key, t);
    }
    if (o.envio && !t.envio) {
      t.envio = o.envio;
      t.tel = o.tel;
      t.label = tabLabel(t);
    }
    t.orders.push(o);
    t.total += o.total;
    t.paid += paid.get(o.id) ?? 0;
    t.openedAt = Math.min(t.openedAt, o.sentAt);
    if (!t.waiters.some((w) => w.id === o.by)) t.waiters.push({ id: o.by, name: o.byName });
    const st = orderStatus(o);
    if (st === 'nuevo' || st === 'preparando') t.inKitchen += 1;
    if (st === 'listo') t.ready += 1;
    if (o.billAt) t.billAt = Math.max(t.billAt ?? 0, o.billAt);
  }
  const list = [...tabs.values()];
  for (const t of list) {
    t.orders.sort((a, b) => a.sentAt - b.sentAt);
    t.remaining = Math.max(0, t.total - t.paid);
  }
  const rank = (t: Tab) => (t.lugar === 'mesa' ? 0 : t.lugar === 'retirar' ? 1 : 2);
  return list.sort((a, b) => rank(a) - rank(b) || (a.mesa ?? 0) - (b.mesa ?? 0) || a.openedAt - b.openedAt);
}

/** La mesa abierta a la que se sumaría un pedido nuevo para ese lugar, si ya existe. */
export function findOpenTab(tabs: Tab[], lugar: Lugar, mesa: number | null, cliente: string | null): Tab | undefined {
  const key = tabKeyOf({ id: '', lugar, mesa, cliente });
  return tabs.find((t) => t.key === key);
}

export interface BillLine {
  name: string;
  price: number;
  qty: number;
  total: number;
}

/** La cuenta: todo lo pedido en la mesa, sumado por producto (sin lo anulado). */
export function billLines(orders: Order[]): BillLine[] {
  const lines = new Map<string, BillLine>();
  for (const o of orders) {
    if (o.voidedAt) continue;
    for (const i of o.items) {
      const k = `${i.name}|${i.price}`;
      const l = lines.get(k) ?? { name: i.name, price: i.price, qty: 0, total: 0 };
      l.qty += i.qty;
      l.total += i.qty * i.price;
      lines.set(k, l);
    }
  }
  return [...lines.values()];
}
