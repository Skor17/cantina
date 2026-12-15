import { describe, expect, it } from 'vitest';
import { matchesSearch, orderTimeline } from './historial';
import type { Order, OrderItem, Payment } from './types';

const T0 = Date.parse('2026-12-12T21:00:00-03:00');
const MIN = 60_000;
const item = (name: string, station: 'cocina' | 'directo' = 'cocina', note = ''): OrderItem => ({ pid: name, name, price: 1000, qty: 1, cat: 'Comida', station, note });
const staff = [
  { id: 'ana', name: 'Ana' },
  { id: 'fer', name: 'Fernanda' },
];

function order(extra: Partial<Order> = {}): Order {
  return {
    id: 'o1', jornada: '2026-12-12', code: 'L-14', seq: 14, lugar: 'mesa', mesa: 5, cliente: null, note: '', items: [item('Hamburguesa')], total: 1000,
    kitchen: true, by: 'lucia', byName: 'Lucía', sentAt: T0, done: false, closedAt: null, ...extra,
  };
}
function pay(extra: Partial<Payment> = {}): Payment {
  return { id: 'p1', jornada: '2026-12-12', orderIds: ['o1'], label: 'Mesa 5', lugar: 'mesa', amount: 1000, method: 'efectivo', by: 'lucia', byName: 'Lucía', at: T0 + 40 * MIN, ...extra };
}

describe('historial: pasos de un pedido', () => {
  it('cuenta todo en orden: cargado, coordinación, cocina, listo, entregado, cuenta y cobro', () => {
    const o = order({ coordAt: T0 + 2 * MIN, prepAt: T0 + 5 * MIN, readyAt: T0 + 20 * MIN, deliveredAt: T0 + 22 * MIN, deliveredBy: 'ana', deliveredTo: 'mozo', billAt: T0 + 35 * MIN });
    const pasos = orderTimeline(o, [pay(), pay({ id: 'otro', orderIds: ['o9'] })], staff);
    expect(pasos.map((p) => p.text)).toEqual([
      'Lo cargó Lucía (L-14)',
      'Coordinación lo mandó a cocina',
      'Cocina empezó a prepararlo',
      'Listo en cocina (20 min desde que se pidió)',
      'Entregado al mozo · lo marcó Ana',
      'Pidieron la cuenta',
      expect.stringMatching(/^Cobrado \$\s?1\.000 en efectivo · lo cobró Lucía$/),
    ]);
  });

  it('sin cocina (bebidas) no muestra pasos de cocina; lo cargado por Coordinación no repite "lo mandó"', () => {
    expect(orderTimeline(order({ kitchen: false, readyAt: T0, deliveredAt: T0, done: true }), [], staff)).toHaveLength(1);
    expect(orderTimeline(order({ coordAt: T0 }), [], staff)).toHaveLength(1);
  });

  it('anulado y cobro anulado quedan marcados, con quién y por qué', () => {
    const o = order({ voidedAt: T0 + 50 * MIN, voidedBy: 'fer', voidReason: 'se cargó dos veces' });
    const pasos = orderTimeline(o, [pay({ orderIds: ['o1', 'o2'], voidedAt: T0 + 49 * MIN, voidedBy: 'fer', method: 'transferencia' })], staff);
    expect(pasos.at(-1)).toMatchObject({ bad: true, text: 'Anulado por Fernanda: se cargó dos veces' });
    expect(pasos.find((p) => p.text.startsWith('Cobrado'))!.text).toContain('por transferencia (toda la cuenta de Mesa 5)');
    expect(pasos.find((p) => p.text.startsWith('Se anuló'))).toMatchObject({ bad: true });
  });

  it('a cuenta dice a nombre de quién quedó anotado', () => {
    const pasos = orderTimeline(order(), [pay({ method: 'cuenta', deudor: 'Juan Pérez' })], staff);
    expect(pasos.at(-1)!.text).toMatch(/^Anotado a cuenta de Juan Pérez: /);
  });
});

describe('historial: buscar', () => {
  const o = order({ lugar: 'retirar', mesa: null, cliente: 'María José', tel: '3436337165', items: [item('Empanada de carne', 'cocina', 'sin comino')] });
  it('por nombre sin importar acentos ni mayúsculas, por producto, código o nota', () => {
    for (const q of ['maria', 'JOSÉ', 'empanada', 'l-14', 'comino', 'lucia', 'maria empanada', '']) expect(matchesSearch(o, q), q).toBe(true);
    expect(matchesSearch(o, 'pizza')).toBe(false);
  });
  it('un número busca la mesa, el número de pedido o el teléfono', () => {
    expect(matchesSearch(order(), '5')).toBe(true);
    expect(matchesSearch(order(), '14')).toBe(true);
    expect(matchesSearch(order(), '1')).toBe(false);
    expect(matchesSearch(o, '6337')).toBe(true);
  });
});
