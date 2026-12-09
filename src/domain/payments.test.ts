import { describe, expect, it } from 'vitest';
import { changeFor, debtorsFrom, debtsFrom, paidByOrder, remainingFor, suggestCash } from './payments';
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

describe('a cuenta (anotados)', () => {
  const juan1 = pay(['a'], 5000, { id: 'j1', method: 'cuenta', deudor: 'Juan', tel: '11 2233-4455', at: 1 });
  const juan2 = pay(['b'], 3000, { id: 'j2', method: 'cuenta', deudor: 'juan ', tel: '1122334455', at: 2 });
  const ana = pay(['c'], 2000, { id: 'a1', method: 'cuenta', deudor: 'Ana', tel: '221555', at: 3 });
  const cobro = (deuda: string, amount: number, extra: Partial<Payment> = {}) => pay([], amount, { deuda, at: 10, ...extra });

  it('lo anotado cuenta como pagado para la mesa (se cierra), lo que cobra la deuda no se suma dos veces', () => {
    const paid = paidByOrder([{ id: 'a', total: 5000 }], [juan1, cobro('j1', 5000)]);
    expect(paid.get('a')).toBe(5000);
  });

  it('cada deuda baja con sus cobros; los anulados no cuentan', () => {
    const debts = debtsFrom([juan1, juan2, ana, cobro('j1', 2000), cobro('j1', 1000, { voidedAt: 11 }), cobro('a1', 2000)]);
    expect(debts.map((d) => [d.origin.id, d.pagado, d.saldo])).toEqual([
      ['j1', 2000, 3000],
      ['j2', 0, 3000],
      ['a1', 2000, 0],
    ]);
  });

  it('una cuenta anotada y después anulada no es deuda', () => {
    expect(debtsFrom([{ ...juan1, voidedAt: 5 }])).toEqual([]);
  });

  it('agrupa por persona (mismo nombre y teléfono, sin importar mayúsculas ni guiones)', () => {
    const people = debtorsFrom(debtsFrom([juan1, juan2, ana, cobro('a1', 500)]));
    expect(people.map((p) => [p.nombre, p.saldo, p.debts.length])).toEqual([
      ['Juan', 8000, 2],
      ['Ana', 1500, 1],
    ]);
  });
});
