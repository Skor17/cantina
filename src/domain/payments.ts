import type { Order, PayMethod, Payment } from './types';

/** Cómo se cobra en el Poli: efectivo, transferencia (o Mercado Pago) y a cuenta. */
export const METHODS: PayMethod[] = ['efectivo', 'transferencia', 'cuenta'];
/** Con qué se paga una deuda (plata de verdad). */
export const MONEY_METHODS: PayMethod[] = ['efectivo', 'transferencia'];

export const METHOD_LABEL: Record<PayMethod, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  mp: 'Mercado Pago',
  cuenta: 'A cuenta',
};

export const METHOD_ICON: Record<PayMethod, string> = { efectivo: '💵', transferencia: '🏦', mp: '📱', cuenta: '📒' };

/** Entra plata (todo menos "a cuenta"). */
export const isMoney = (m: PayMethod) => m !== 'cuenta';

/**
 * Cuánto se cobró de cada pedido. Un cobro de varios pedidos (cuenta de la mesa) se reparte en el
 * orden en que se listaron; lo que sobre queda en el último. Los cobros anulados no cuentan.
 * "A cuenta" cubre el pedido (queda la deuda aparte); el cobro posterior de esa deuda no vuelve a contar.
 */
export function paidByOrder(orders: Pick<Order, 'id' | 'total'>[], payments: Payment[]): Map<string, number> {
  const totals = new Map(orders.map((o) => [o.id, o.total]));
  const paid = new Map<string, number>();
  for (const p of payments) {
    if (p.voidedAt || p.deuda) continue;
    let left = p.amount;
    p.orderIds.forEach((id, i) => {
      const owed = Math.max(0, (totals.get(id) ?? 0) - (paid.get(id) ?? 0));
      const part = i === p.orderIds.length - 1 ? left : Math.min(left, owed);
      paid.set(id, (paid.get(id) ?? 0) + part);
      left -= part;
    });
  }
  return paid;
}

export const remainingFor = (o: Pick<Order, 'id' | 'total'>, paid: Map<string, number>) =>
  Math.max(0, o.total - (paid.get(o.id) ?? 0));

export const changeFor = (amount: number, received: number) => Math.max(0, received - amount);

/** Billetes con los que probablemente paguen: para tocar un botón en vez de escribir. */
export function suggestCash(total: number): number[] {
  if (total <= 0) return [];
  const rounded = [1000, 2000, 10_000, 20_000].map((step) => Math.ceil(total / step) * step);
  return [...new Set(rounded)].filter((v) => v > total).sort((a, b) => a - b).slice(0, 3);
}

// ---------- Anotados (deudas "a cuenta") ----------

export interface Debt {
  /** El cobro "a cuenta" que generó la deuda. */
  origin: Payment;
  /** Cobros de esta deuda (sin anulados), del más viejo al más nuevo. */
  cobros: Payment[];
  pagado: number;
  saldo: number;
}

/**
 * Deudas a partir de los cobros "a cuenta" y de los cobros de deuda. Una deuda se cancela cuando lo
 * cobrado llega al monto: no hay un estado guardado aparte, así nunca queda desincronizado.
 */
export function debtsFrom(payments: Payment[]): Debt[] {
  const byOrigin = new Map<string, Payment[]>();
  for (const p of payments) {
    if (!p.deuda || p.voidedAt) continue;
    const list = byOrigin.get(p.deuda) ?? [];
    list.push(p);
    byOrigin.set(p.deuda, list);
  }
  return payments
    .filter((p) => p.method === 'cuenta' && !p.voidedAt && !p.deuda)
    .map((origin) => {
      const cobros = (byOrigin.get(origin.id) ?? []).sort((a, b) => a.at - b.at);
      const pagado = cobros.reduce((s, c) => s + c.amount, 0);
      return { origin, cobros, pagado, saldo: Math.max(0, origin.amount - pagado) };
    })
    .sort((a, b) => a.origin.at - b.origin.at);
}

/** Deudas agrupadas por persona (mismo nombre y teléfono): cuánto debe en total cada uno. */
export function debtorsFrom(debts: Debt[]): Array<{ key: string; nombre: string; tel: string; saldo: number; debts: Debt[] }> {
  const map = new Map<string, { key: string; nombre: string; tel: string; saldo: number; debts: Debt[] }>();
  for (const d of debts) {
    const nombre = d.origin.deudor ?? '(sin nombre)';
    const tel = d.origin.tel ?? '';
    const key = `${nombre.trim().toLowerCase()}|${tel.replace(/\D/g, '')}`;
    const g = map.get(key) ?? { key, nombre, tel, saldo: 0, debts: [] };
    g.saldo += d.saldo;
    g.debts.push(d);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.saldo - a.saldo || a.nombre.localeCompare(b.nombre, 'es'));
}
