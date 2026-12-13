import { describe, expect, it } from 'vitest';
import { EXTRA_CAT, aggregate, cashByPerson, controlDiff, pendingCash, summarizeDay, unpaidOrders, unverifiedPayments } from './reports';
import type { Gasto, Lugar, Order, Payment } from './types';

const T = Date.parse('2026-12-05T21:00:00-03:00');
const o = (id: string, by: string, items: Array<[string, number, number]>, extra: Partial<Order> = {}): Order => ({
  id, jornada: '2026-12-05', code: id, seq: 1, lugar: 'mesa', mesa: 1, cliente: null, note: '', kitchen: true,
  items: items.map(([name, price, qty]) => ({ pid: name, name, price, qty, cat: 'Comida', station: 'cocina', note: '' })),
  total: items.reduce((s, [, price, qty]) => s + price * qty, 0),
  by, byName: by === 'lu' ? 'Lucía' : 'Martina', sentAt: T, done: false, closedAt: null, ...extra,
});
const pay = (orderIds: string[], amount: number, method: Payment['method'], by: string, extra: Partial<Payment> = {}): Payment => ({
  id: orderIds.join() + method + amount, jornada: '2026-12-05', orderIds, label: 'Mesa 1', lugar: 'mesa' as Lugar, amount, method, by,
  byName: by === 'lu' ? 'Lucía' : 'Martina', at: T, ...extra,
});

describe('resumen de la jornada', () => {
  const orders = [
    o('1', 'lu', [['Hamburguesa', 5500, 2]], { mesa: 5 }),
    o('2', 'lu', [['Gaseosa', 2000, 1]], { mesa: 5 }),
    o('3', 'ma', [['Hamburguesa', 5500, 1]], { lugar: 'caja', mesa: null, sentAt: T + 3_600_000 }),
    o('4', 'ma', [['Pizza', 2500, 4]], { voidedAt: T + 1 }),
    o('5', 'ma', [['Papas', 3000, 1]], { mesa: 8 }),
  ];
  const payments = [
    pay(['1', '2'], 10000, 'efectivo', 'lu'), // la mesa 5 se pagó en dos partes
    pay(['1', '2'], 3000, 'transferencia', 'lu'),
    pay(['3'], 5500, 'mp', 'ma'),
    pay(['5'], 3000, 'efectivo', 'ma', { voidedAt: T + 2 }), // cobro anulado: la mesa 8 sigue debiendo
  ];
  const gasto = (concepto: string, monto: number, deCaja: boolean, extra: Partial<Gasto> = {}): Gasto =>
    ({ id: concepto, jornada: '2026-12-05', concepto, monto, deCaja, by: 'lu', byName: 'Lucía', at: T, ...extra });
  const gastos = [gasto('Hielo', 1000, true), gasto('Pan', 3000, false), gasto('Error', 9999, true, { voidedAt: T + 1 })];
  const practica = o('9', 'lu', [['Pizza', 9000, 1]], { practice: true });
  const s = summarizeDay('2026-12-05', [...orders, practica], [...payments, pay(['9'], 9000, 'efectivo', 'lu', { practice: true })], gastos);

  it('totales sin anulados; una cuenta pagada en dos partes cuenta una vez', () => {
    expect(s.pedidos).toBe(4);
    expect(s.anulados).toBe(1);
    expect(s.vendido).toBe(21500);
    expect(s.cobrado).toBe(18500);
    expect(s.cuentas).toBe(2);
    expect(s.ticketPromedio).toBe(9250);
    expect(s.porCobrar).toBe(3000);
  });

  it('por medio de pago, por lugar y por hora', () => {
    expect(s.porMedio).toEqual({ efectivo: 10000, transferencia: 3000, mp: 5500, cuenta: 0 });
    expect(s.porLugar).toEqual({ mesa: 16000, caja: 5500, retirar: 0 });
    expect(s.porHora[21]).toBe(16000);
    expect(s.porHora[22]).toBe(5500);
  });

  it('rendición: cada uno rinde lo que cobró', () => {
    expect(s.porPersona.find((p) => p.staffId === 'lu')).toMatchObject({ pedidos: 2, vendido: 13000, efectivo: 10000, transferencia: 3000 });
    expect(s.porPersona.find((p) => p.staffId === 'ma')).toMatchObject({ pedidos: 2, vendido: 8500, mp: 5500, efectivo: 0 });
  });

  it('gastos y ganancia real (sin anulados); lo de práctica no cuenta', () => {
    expect(s.gastos).toBe(4000);
    expect(s.gastosCaja).toBe(1000);
    expect(s.ganancia).toBe(14500);
    expect(s.pedidos).toBe(4); // el pedido de práctica no está
  });

  it('en modo práctica se resume solo lo de práctica', () => {
    const p = summarizeDay('2026-12-05', [...orders, practica], [...payments, pay(['9'], 9000, 'efectivo', 'lu', { practice: true })], gastos, true);
    expect(p.pedidos).toBe(1);
    expect(p.cobrado).toBe(9000);
    expect(p.gastos).toBe(0);
    expect(unverifiedPayments([...payments, pay(['9'], 9000, 'mp', 'lu', { practice: true })], true).map((x) => x.amount)).toEqual([9000]);
  });

  it('efectivo que los mozos todavía no rindieron, por persona', () => {
    const list = [
      pay(['a'], 1000, 'efectivo', 'lu', { aRendir: true, at: T + 5 }),
      pay(['b'], 2000, 'efectivo', 'lu', { aRendir: true, at: T + 1 }),
      pay(['c'], 4000, 'efectivo', 'ma', { aRendir: true }),
      pay(['d'], 500, 'efectivo', 'lu', { aRendir: true, rendidoAt: T }), // ya rendido
      pay(['e'], 700, 'efectivo', 'lu', { aRendir: true, voidedAt: T }), // anulado
      pay(['f'], 900, 'efectivo', 'lu'), // lo cobró la caja
      pay(['g'], 800, 'efectivo', 'lu', { aRendir: true, practice: true }),
    ];
    const pending = pendingCash(list);
    expect(pending.map((p) => p.amount).sort()).toEqual([1000, 2000, 4000]);
    const groups = cashByPerson(pending);
    expect(groups.map((g) => [g.staffId, g.total])).toEqual([['ma', 4000], ['lu', 3000]]);
    expect(groups[1]!.payments.map((p) => p.amount)).toEqual([2000, 1000]); // por hora
    expect(pendingCash(list, true).map((p) => p.amount)).toEqual([800]);
  });

  it('transferencias y MP sin verificar', () => {
    const list = unverifiedPayments([...payments, pay(['x'], 100, 'mp', 'lu', { verifiedAt: T })]);
    expect(list.map((p) => [p.method, p.amount])).toEqual([['transferencia', 3000], ['mp', 5500]]);
  });

  it('productos más vendidos primero y lo vendido por mesa', () => {
    expect(s.porProducto[0]).toEqual({ pid: 'Hamburguesa', name: 'Hamburguesa', qty: 3, total: 16500 });
    expect(s.porProducto.find((p) => p.name === 'Pizza')).toBeUndefined();
    expect(s.porMesa).toEqual([{ mesa: 5, pedidos: 2, total: 13000 }, { mesa: 8, pedidos: 1, total: 3000 }]);
  });

  it('lista lo que falta cobrar', () => {
    expect(unpaidOrders(orders, payments).map((x) => [x.order.id, x.falta])).toEqual([['5', 3000]]);
  });
});

describe('semana / temporada', () => {
  const day = (jornada: string, vendido: number, pid: string, qty: number) =>
    ({ ...summarizeDay(jornada, [], []), vendido, cobrado: vendido, gastos: 500, ganancia: vendido - 500, cuentas: 1, porProducto: [{ pid, name: pid, qty, total: vendido }] });

  it('suma jornadas, combina productos y ordena los días', () => {
    const r = aggregate([day('2026-12-06', 1000, 'pan', 2), day('2026-12-05', 3000, 'pan', 5), day('2026-12-07', 500, 'agua', 1)]);
    expect(r.dias.map((d) => d.jornada)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07']);
    expect(r.vendido).toBe(4500);
    expect(r.cuentas).toBe(3);
    expect(r.ticketPromedio).toBe(1500);
    expect(r.gastos).toBe(1500);
    expect(r.ganancia).toBe(3000);
    expect(r.porProducto).toEqual([{ pid: 'pan', name: 'pan', qty: 7, total: 4000 }, { pid: 'agua', name: 'agua', qty: 1, total: 500 }]);
  });
});

describe('a cuenta, cobros de deudas, pileta y control', () => {
  const orders = [
    o('1', 'lu', [['Pizza', 9000, 1]], { mesa: 2 }),
    o('2', 'ca', [['Pileta', 3000, 1]], { lugar: 'caja', mesa: null }),
    o('3', 'lu', [['Papas', 4000, 1]], { mesa: 7 }),
  ];
  orders[1]!.items[0]!.cat = EXTRA_CAT;
  const payments = [
    pay(['1'], 5000, 'efectivo', 'ca'),
    pay(['1'], 4000, 'cuenta', 'ca', { id: 'deuda-juan', deudor: 'Juan', tel: '1122334455' }), // la mesa 2 dejó 4000 anotados
    pay(['2'], 3000, 'transferencia', 'ca'),
    // Pedro paga hoy 2000 de una deuda de otro día: entra plata pero no es venta de hoy
    pay([], 2000, 'efectivo', 'ca', { id: 'cobro-pedro', deuda: 'deuda-vieja', label: 'Deuda · Pedro' }),
  ];
  const s = summarizeDay('2026-12-05', orders, payments, []);

  it('lo anotado a cuenta no es plata; lo cobrado de deudas sí', () => {
    expect(s.porMedio).toEqual({ efectivo: 7000, transferencia: 3000, mp: 0, cuenta: 4000 });
    expect(s.cobrado).toBe(10000);
    expect(s.cobrosDeuda).toBe(2000);
    expect(s.extras).toBe(3000);
    expect(s.porCobrar).toBe(4000); // las papas de la mesa 7
  });

  it('la mesa pagada con plata + a cuenta queda cerrada (no figura sin cobrar)', () => {
    expect(unpaidOrders(orders, payments).map((u) => u.order.id)).toEqual(['3']);
  });

  it('control: vendido = cobrado − deudas viejas + a cuenta + sin cobrar', () => {
    expect(s.vendido).toBe(16000);
    expect(controlDiff(s)).toBe(0);
    // un cobro de más rompe el control
    const mal = summarizeDay('2026-12-05', orders, [...payments, pay(['3'], 5000, 'efectivo', 'ca')], []);
    expect(controlDiff(mal)).toBe(-1000);
  });

  it('el período suma los campos nuevos', () => {
    const r = aggregate([s, s]);
    expect(r.cobrosDeuda).toBe(4000);
    expect(r.extras).toBe(6000);
    expect(r.porMedio.cuenta).toBe(8000);
    expect(controlDiff(r)).toBe(0);
  });

  it('solo las transferencias se verifican (no lo anotado ni el efectivo)', () => {
    expect(unverifiedPayments(payments).map((p) => p.method)).toEqual(['transferencia']);
  });
});

describe('encargues de otros días', () => {
  // "Chavela" se pidió el 12-10 y se paga el 12-11: el 12-11 solo tiene sus propios pedidos
  const hoy = o('h1', 'ca', [['Pizza', 3000, 1]], { jornada: '2026-12-11' });
  const chavela = o('c1', 'lu', [['Torta', 4200, 1]], { jornada: '2026-12-10', lugar: 'retirar', mesa: null, cliente: 'Chavela Vargas' });

  it('lo cobrado de un pedido de otro día no es venta de hoy y el control da 0', () => {
    const payments = [pay(['c1'], 4200, 'transferencia', 'ca', { jornada: '2026-12-11' }), pay(['h1'], 3000, 'efectivo', 'ca', { jornada: '2026-12-11' })];
    const s = summarizeDay('2026-12-11', [hoy], payments);
    expect(s.cobrado).toBe(7200);
    expect(s.otrosDias).toBe(4200);
    expect(s.ticketPromedio).toBe(1500);
    expect(controlDiff(s)).toBe(0);
    // sin el campo nuevo se vería la diferencia falsa
    expect(controlDiff({ ...s, otrosDias: 0 })).toBe(-4200);
    // y el día del pedido (12-10) no tiene el cobro: queda sin cobrar
    const d10 = summarizeDay('2026-12-10', [chavela], []);
    expect(d10.porCobrar).toBe(4200);
    expect(controlDiff(d10)).toBe(0);
  });

  it('también cuenta si el encargue se dejó a cuenta', () => {
    const payments = [pay(['c1'], 4200, 'cuenta', 'ca', { jornada: '2026-12-11', deudor: 'Chavela', tel: '1' })];
    const s = summarizeDay('2026-12-11', [hoy], payments);
    expect(s.otrosDias).toBe(4200);
    expect(s.porCobrar).toBe(3000); // lo de hoy sigue sin cobrar
    expect(controlDiff(s)).toBe(0);
  });

  it('un cobro de pedidos de hoy y de otro día: los de hoy se llevan primero lo que deben', () => {
    const s = summarizeDay('2026-12-11', [hoy], [pay(['c1', 'h1'], 7200, 'efectivo', 'ca', { jornada: '2026-12-11' })]);
    expect(s.otrosDias).toBe(4200);
    expect(s.porCobrar).toBe(0);
    expect(controlDiff(s)).toBe(0);
  });

  it('los cobros anulados y de deudas no cuentan; el período suma', () => {
    const anulado = pay(['c1'], 4200, 'efectivo', 'ca', { voidedAt: T });
    const deuda = pay(['c1'], 1000, 'efectivo', 'ca', { deuda: 'x' });
    expect(summarizeDay('2026-12-11', [hoy], [anulado, deuda]).otrosDias).toBe(0);
    const s = summarizeDay('2026-12-11', [hoy], [pay(['c1'], 4200, 'efectivo', 'ca')]);
    expect(aggregate([s, s]).otrosDias).toBe(8400);
  });
});
