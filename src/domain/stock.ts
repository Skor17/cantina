// Stock del día: la caja carga cuánto hay hoy de los productos que se controlan (ej. 60 panes de
// hamburguesa) y la app descuenta lo vendido. Lo que queda se calcula de los pedidos (no se lleva
// un contador aparte), así nunca se desincroniza aunque haya pedidos hechos sin señal.
import type { Order, Product, StockDay } from './types';

/** Unidades vendidas hoy por producto (sin anulados). */
export function soldByProduct(orders: Order[]): Map<string, number> {
  const sold = new Map<string, number>();
  for (const o of orders) {
    if (o.voidedAt) continue;
    for (const i of o.items) sold.set(i.pid, (sold.get(i.pid) ?? 0) + i.qty);
  }
  return sold;
}

/** Quedan pocas: 2 o menos, o menos del 15 % de lo que había. */
export const isLow = (available: number, remaining: number) => remaining > 0 && remaining <= Math.max(2, Math.ceil(available * 0.15));

export interface StockLine {
  product: Product;
  /** null = todavía no se cargó cuánto hay hoy. */
  available: number | null;
  sold: number;
  remaining: number | null;
  low: boolean;
  /** Se terminó (por stock en cero) o lo marcaron agotado a mano. */
  out: boolean;
}

/** Estado de stock de los productos con control de stock, para la pantalla de Stock. */
export function stockLines(products: Product[], day: StockDay | null, orders: Order[]): StockLine[] {
  const sold = soldByProduct(orders);
  return products
    .filter((p) => p.active && p.stock)
    .map((product) => {
      const available = day?.items[product.id] ?? null;
      const s = sold.get(product.id) ?? 0;
      const remaining = available === null ? null : available - s;
      return {
        product,
        available,
        sold: s,
        remaining,
        low: available !== null && remaining !== null && isLow(available, remaining),
        out: product.out || (remaining !== null && remaining <= 0),
      };
    });
}

/** Lo que queda de cada producto con stock cargado (para mostrar "quedan 3" en el menú). */
export function remainingMap(products: Product[], day: StockDay | null, orders: Order[]): Map<string, { remaining: number; low: boolean }> {
  const out = new Map<string, { remaining: number; low: boolean }>();
  for (const l of stockLines(products, day, orders)) {
    if (l.remaining !== null && l.available !== null) out.set(l.product.id, { remaining: l.remaining, low: l.low });
  }
  return out;
}

/** Para empezar el día: lo que quedó en la jornada anterior (no baja de cero). */
export function leftover(day: StockDay | null, soldThatDay: Map<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!day) return out;
  for (const [pid, available] of Object.entries(day.items)) out[pid] = Math.max(0, available - (soldThatDay.get(pid) ?? 0));
  return out;
}
