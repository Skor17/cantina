import { describe, expect, it } from 'vitest';
import { isLow, leftover, remainingMap, soldByProduct, stockLines } from './stock';
import type { Order, Product, StockDay } from './types';

const prod = (id: string, stock = true): Product =>
  ({ id, name: id, price: 1000, cat: 'Comida', station: 'cocina', stock, out: false, active: true });
const order = (items: Array<[string, number]>, voided = false): Order => ({
  id: Math.random().toString(36), jornada: '2026-12-05', code: 'L-1', seq: 1, lugar: 'mesa', mesa: 1, cliente: null, note: '',
  items: items.map(([pid, qty]) => ({ pid, name: pid, price: 1000, qty, cat: 'Comida', station: 'cocina', note: '' })),
  total: 0, kitchen: true, by: 'x', byName: 'X', sentAt: 0, done: false, closedAt: null, ...(voided ? { voidedAt: 1 } : {}),
});
const day = (items: Record<string, number>): StockDay => ({ jornada: '2026-12-05', items, updatedAt: 0 });

describe('stock del día', () => {
  const products = [prod('pan'), prod('medallon'), prod('gaseosa', false)];
  const orders = [order([['pan', 3], ['medallon', 3]]), order([['pan', 2]]), order([['pan', 50]], true)];

  it('cuenta lo vendido sin anulados', () => {
    expect(soldByProduct(orders).get('pan')).toBe(5);
  });

  it('calcula lo que queda solo de los productos controlados', () => {
    const lines = stockLines(products, day({ pan: 6, medallon: 30 }), orders);
    expect(lines.map((l) => l.product.id)).toEqual(['pan', 'medallon']);
    expect(lines[0]).toMatchObject({ available: 6, sold: 5, remaining: 1, low: true, out: false });
    expect(lines[1]).toMatchObject({ remaining: 27, low: false });
  });

  it('en cero queda agotado; sin cargar el día no se sabe', () => {
    const lines = stockLines(products, day({ pan: 5 }), orders);
    expect(lines[0]).toMatchObject({ remaining: 0, out: true });
    expect(lines[1]).toMatchObject({ available: null, remaining: null, out: false });
    expect(remainingMap(products, day({ pan: 5 }), orders).has('medallon')).toBe(false);
  });

  it('"quedan pocas": 2 o menos, o menos del 15 %', () => {
    expect(isLow(100, 15)).toBe(true);
    expect(isLow(100, 16)).toBe(false);
    expect(isLow(5, 2)).toBe(true);
    expect(isLow(5, 0)).toBe(false); // cero ya es agotado
  });

  it('lo que quedó ayer sirve para arrancar hoy', () => {
    expect(leftover(day({ pan: 6, medallon: 2 }), new Map([['pan', 5], ['medallon', 9]]))).toEqual({ pan: 1, medallon: 0 });
  });
});
