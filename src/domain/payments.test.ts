import { describe, expect, it } from 'vitest';
import { changeFor, paidByOrder, remainingFor, suggestCash } from './payments';
import type { Payment } from './types';

const pay = (orderIds: string[], amount: number, extra: Partial<Payment> = {}): Payment =>
  ({ id: Math.random().toString(36), jornada: '2026-12-05', orderIds, label: 'Mesa 1', lugar: 'mesa', amount, method: 'efectivo', by: 'lucia', byName: 'Lucía', at: 0, ...extra });

describe('cobros', () => {
  const orders = [{ id: 'a', total: 5000 }, { id: 'b', total: 3000 }];

  it('suma pagos parciales y descuenta anulados', () => {
    const paid = paidByOrder(orders, [pay(['a'], 2000), pay(['a'], 3000), pay(['b'], 3000, { voidedAt: 1 })]);
    expect(paid.get('a')).toBe(5000);
    expect(remainingFor(orders[0]!, paid)).toBe(0);
    expect(remainingFor(orders[1]!, paid)).toBe(3000);
  });

  it('reparte la cuenta de la mesa entre sus pedidos', () => {
    const paid = paidByOrder(orders, [pay(['a', 'b'], 8000)]);
    expect(paid.get('a')).toBe(5000);
    expect(paid.get('b')).toBe(3000);
  });

  it('calcula el vuelto', () => {
    expect(changeFor(5500, 10000)).toBe(4500);
    expect(changeFor(5500, 5000)).toBe(0);
  });

  it('sugiere billetes probables', () => {
    expect(suggestCash(5500)).toEqual([6000, 10000, 20000]);
    expect(suggestCash(2000)).toEqual([10000, 20000]);
    expect(suggestCash(0)).toEqual([]);
  });
});
