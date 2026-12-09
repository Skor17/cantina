import { describe, expect, it } from 'vitest';
import { billLines, findOpenTab, openTabs } from './tabs';
import type { Lugar, Order, Payment } from './types';

const T = Date.parse('2026-12-05T21:00:00-03:00');
let n = 0;
function o(lugar: Lugar, where: number | string, items: Array<[string, number, number]>, extra: Partial<Order> = {}): Order {
  n += 1;
  return {
    id: `o${n}`, jornada: '2026-12-05', code: `L-${n}`, seq: n, lugar,
    mesa: lugar === 'mesa' ? Number(where) : null, cliente: lugar === 'mesa' ? null : String(where), note: '',
    items: items.map(([name, price, qty]) => ({ pid: name, name, price, qty, cat: 'Comida', station: 'cocina', note: '' })),
    total: items.reduce((s, [, price, qty]) => s + price * qty, 0), kitchen: true,
    by: 'lucia', byName: 'Lucía', sentAt: T + n * 60_000, done: false, closedAt: null, ...extra,
  };
}
const pay = (orderIds: string[], amount: number): Payment =>
  ({ id: `p${orderIds.join()}`, jornada: '2026-12-05', orderIds, label: 'Mesa', lugar: 'mesa', amount, method: 'efectivo', by: 'lucia', byName: 'Lucía', at: T });

describe('mesas abiertas', () => {
  const a = o('mesa', 5, [['Gaseosa', 2000, 2]], { readyAt: T, deliveredAt: T, done: true });
  const b = o('mesa', 5, [['Hamburguesa', 5500, 2]], { readyAt: T + 1 }, );
  const c = o('mesa', 2, [['Papas', 3000, 1]], { by: 'martina', byName: 'Martina' });
  const d = o('retirar', 'Juan Pérez', [['Pancho', 1500, 2]]);
  const cerrado = o('mesa', 5, [['Pizza', 9000, 1]], { closedAt: T + 99 }); // de una cuenta anterior
  const anulado = o('mesa', 5, [['Pizza', 9000, 1]], { voidedAt: T, closedAt: T });
  const tabs = openTabs([a, b, c, d, cerrado, anulado], [pay([a.id, b.id], 4000)]);

  it('agrupa los pedidos sin cobrar por mesa, mesas primero y por número', () => {
    expect(tabs.map((t) => t.label)).toEqual(['Mesa 2', 'Mesa 5', 'Para retirar · Juan Pérez']);
  });

  it('suma la cuenta, descuenta pagos parciales y cuenta lo que está listo', () => {
    const m5 = tabs.find((t) => t.mesa === 5)!;
    expect(m5.orders.map((x) => x.id)).toEqual([a.id, b.id]); // sin el cerrado ni el anulado
    expect(m5.total).toBe(15000);
    expect(m5.paid).toBe(4000);
    expect(m5.remaining).toBe(11000);
    expect(m5.ready).toBe(1);
    expect(m5.inKitchen).toBe(0);
  });

  it('encuentra la mesa abierta para sumarle un pedido (sin importar tildes en el nombre)', () => {
    expect(findOpenTab(tabs, 'mesa', 2, null)?.waiters).toEqual([{ id: 'martina', name: 'Martina' }]);
    expect(findOpenTab(tabs, 'retirar', null, 'juan perez')?.label).toBe('Para retirar · Juan Pérez');
    expect(findOpenTab(tabs, 'mesa', 9, null)).toBeUndefined();
  });

  it('la cuenta suma cada producto de todos los pedidos', () => {
    const lines = billLines([a, b, o('mesa', 5, [['Gaseosa', 2000, 1]])]);
    expect(lines).toEqual([
      { name: 'Gaseosa', price: 2000, qty: 3, total: 6000 },
      { name: 'Hamburguesa', price: 5500, qty: 2, total: 11000 },
    ]);
  });
});

describe('pedir la cuenta', () => {
  it('la mesa muestra la última vez que pidieron la cuenta', () => {
    const x = o('mesa', 9, [['Pizza', 9000, 1]], { billAt: T + 5 });
    const y = o('mesa', 9, [['Gaseosa', 2000, 1]], { billAt: T + 9 });
    const z = o('mesa', 10, [['Papas', 3000, 1]]);
    const tabs = openTabs([x, y, z], []);
    expect(tabs.find((t) => t.mesa === 9)?.billAt).toBe(T + 9);
    expect(tabs.find((t) => t.mesa === 10)?.billAt).toBeNull();
  });
});
