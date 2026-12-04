import type { Order, PayMethod, Payment } from './types';

export const METHODS: PayMethod[] = ['efectivo', 'transferencia', 'mp'];

export const METHOD_LABEL: Record<PayMethod, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  mp: 'Mercado Pago',
};

/**
 * Cuánto se cobró de cada pedido. Un cobro de varios pedidos (cuenta de la mesa) se reparte en el
 * orden en que se listaron; lo que sobre queda en el último. Los cobros anulados no cuentan.
 */
export function paidByOrder(orders: Pick<Order, 'id' | 'total'>[], payments: Payment[]): Map<string, number> {
  const totals = new Map(orders.map((o) => [o.id, o.total]));
  const paid = new Map<string, number>();
  for (const p of payments) {
    if (p.voidedAt) continue;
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
