import { describe, expect, it } from 'vitest';
import {
  addToCart, buildOrder, toggleInCart, canCharge, canDeliver, canMarkReady, canStart, canVoid, cartToItems, changeQty, isLate, lugarLabel, nextSeq, deliverTarget, statusText, DELIVER_BUTTON,
  orderStatus, qtyByProduct, setLineNote, waitsCoord,
} from './orders';
import type { Lugar, Order, OrderItem, Product } from './types';

const prod = (id: string, price: number, station: 'cocina' | 'directo' = 'cocina'): Product =>
  ({ id, name: id, price, cat: station === 'cocina' ? 'Comida' : 'Bebida', station, stock: false, out: false, active: true });
const burger = prod('Hamburguesa', 5500);
const coca = prod('Gaseosa', 2000, 'directo');
const products: Record<string, Product> = { [burger.id]: burger, [coca.id]: coca };
const item = (p: Product, qty = 1): OrderItem => ({ pid: p.id, name: p.name, price: p.price, qty, cat: p.cat, station: p.station, note: '' });
const T0 = Date.parse('2026-12-05T21:00:00-03:00');
const lucia = { id: 'lucia', name: 'Lucía', letter: 'L' };

function order(items: OrderItem[], lugar: Lugar = 'mesa', extra: Partial<Order> = {}, useKitchen = true): Order {
  return {
    id: 'o1',
    ...buildOrder({ jornada: '2026-12-05', staff: lucia, seq: 1, items, lugar, mesa: lugar === 'mesa' ? 4 : null, cliente: lugar === 'mesa' ? null : 'Juan', note: '', now: T0, useKitchen }),
    ...extra,
  };
}

describe('carrito', () => {
  it('suma cantidades del mismo producto y separa líneas con nota', () => {
    let cart = addToCart([], burger.id);
    cart = addToCart(cart, burger.id);
    expect(cart).toHaveLength(1);
    expect(cart[0]!.qty).toBe(2);
    cart = setLineNote(cart, cart[0]!.key, 'sin cebolla');
    cart = addToCart(cart, burger.id); // nueva línea: la anterior tiene nota
    expect(cart).toHaveLength(2);
    expect(qtyByProduct(cart)[burger.id]).toBe(3);
  });

  it('quita la línea cuando la cantidad llega a cero', () => {
    const cart = addToCart([], coca.id);
    expect(changeQty(cart, cart[0]!.key, -1)).toEqual([]);
  });

  it('deja afuera lo agotado (a mano o por stock) y lo informa', () => {
    const cart = addToCart(addToCart([], burger.id), coca.id);
    const manual = cartToItems(cart, { ...products, [coca.id]: { ...coca, out: true } });
    expect(manual.items.map((i) => i.pid)).toEqual([burger.id]);
    expect(manual.removed).toEqual(['Gaseosa']);
    const byStock = cartToItems(cart, products, (p) => p.id === burger.id);
    expect(byStock.removed).toEqual(['Hamburguesa']);
  });
});

describe('formas de vender', () => {
  it('nombra cada una', () => {
    expect(lugarLabel({ lugar: 'mesa', mesa: 5, cliente: null })).toBe('Mesa 5');
    expect(lugarLabel({ lugar: 'retirar', mesa: null, cliente: 'Juan' })).toBe('Para retirar · Juan');
    expect(lugarLabel({ lugar: 'caja', mesa: null, cliente: null })).toBe('Venta en caja');
    expect(lugarLabel({ lugar: 'caja', mesa: null, cliente: 'Ana' })).toBe('Caja · Ana');
  });
});

describe('numeración sin servidor', () => {
  it('sigue desde el mayor número propio de la jornada', () => {
    const orders = [
      { by: 'lucia', jornada: '2026-12-05', seq: 3 },
      { by: 'lucia', jornada: '2026-12-04', seq: 9 }, // otra jornada
      { by: 'martina', jornada: '2026-12-05', seq: 7 }, // otra persona
    ];
    expect(nextSeq(orders, 'lucia', '2026-12-05')).toBe(4);
    expect(nextSeq(orders, 'lucia', '2026-12-05', 5)).toBe(6); // lo guardado en el celular manda si es mayor
    expect(nextSeq([], 'lucia', '2026-12-05')).toBe(1);
  });
});

describe('pedido', () => {
  it('calcula total y código, y nace abierto en la mesa', () => {
    const o = order([item(burger, 2), item(coca)]);
    expect(o.total).toBe(13000);
    expect(o.code).toBe('L-1');
    expect(o.kitchen).toBe(true);
    expect(o.closedAt).toBeNull();
    expect(orderStatus(o)).toBe('nuevo');
  });

  it('solo bebidas: no pasa por cocina y se entrega en el momento', () => {
    const o = order([item(coca, 3)]);
    expect(o.kitchen).toBe(false);
    expect(orderStatus(o)).toBe('entregado');
    expect(o.done).toBe(true);
    expect(o.closedAt).toBeNull(); // pero queda en la cuenta de la mesa
  });

  it('venta en caja: se cobra en el momento; si tiene comida igual pasa por cocina', () => {
    const golosina = order([item(coca)], 'caja');
    expect(golosina.closedAt).toBe(T0);
    expect(golosina.done).toBe(true);
    const pancho = order([item(burger)], 'caja');
    expect(pancho.closedAt).toBe(T0);
    expect(pancho.done).toBe(false);
    expect(orderStatus(pancho)).toBe('nuevo');
  });

  it('para retirar: queda abierto hasta que se cobra', () => {
    const o = order([item(burger)], 'retirar');
    expect(o.closedAt).toBeNull();
    expect(orderStatus(o)).toBe('nuevo');
  });

  it('en modo práctica queda marcado', () => {
    const o = { id: 'x', ...buildOrder({ jornada: '2026-12-05', staff: lucia, seq: 1, items: [item(burger)], lugar: 'mesa', mesa: 1, cliente: null, note: '', now: T0, practice: true }) };
    expect(o.practice).toBe(true);
    expect(order([item(burger)]).practice).toBeUndefined();
  });

  it('si la cocina no usa la app, el pedido va directo a la cuenta', () => {
    const o = order([item(burger)], 'mesa', {}, false);
    expect(o.kitchen).toBe(false);
    expect(orderStatus(o)).toBe('entregado');
    expect(o.closedAt).toBeNull();
  });

  it('el estado es la marca más avanzada, sin importar el orden en que llegaron', () => {
    const base = order([item(burger)]);
    expect(orderStatus({ ...base, deliveredAt: T0 + 5, prepAt: T0 + 9 })).toBe('entregado');
    expect(orderStatus({ ...base, readyAt: T0 + 1, voidedAt: T0 + 2 })).toBe('anulado');
  });

  it('marca demora a los 10 minutos si no está listo', () => {
    const o = order([item(burger)]);
    expect(isLate(o, T0 + 9 * 60_000)).toBe(false);
    expect(isLate(o, T0 + 10 * 60_000)).toBe(true);
    expect(isLate({ ...o, readyAt: T0 + 60_000 }, T0 + 30 * 60_000)).toBe(false);
  });
});

describe('permisos en pantalla', () => {
  const o = order([item(burger)]);

  it('cocina empieza y termina lo que hay que cocinar', () => {
    expect(canStart(o)).toBe(true);
    expect(canMarkReady({ ...o, prepAt: T0 })).toBe(true);
    expect(canStart(order([item(coca)]))).toBe(false); // nada que cocinar
  });

  it('lo listo lo entrega cualquiera; desde cocina también se entrega en mano', () => {
    expect(canDeliver(o)).toBe(false);
    expect(canDeliver({ ...o, readyAt: T0 })).toBe(true);
    expect(canDeliver(o, true)).toBe(true);
  });

  it('anular: abierto y sin entregar lo anula cualquiera; si ya se entregó o cobró, solo caja', () => {
    expect(canVoid(o, 'equipo')).toBe(true);
    expect(canVoid({ ...o, deliveredAt: T0 }, 'equipo')).toBe(false);
    expect(canVoid({ ...o, closedAt: T0 }, 'equipo')).toBe(false);
    expect(canVoid({ ...o, closedAt: T0 }, 'caja')).toBe(true);
    expect(canVoid({ ...o, voidedAt: T0 }, 'admin')).toBe(false);
  });
});

describe('quién cobra y coordinación', () => {
  it('con "toda la plata por la caja" (por defecto) solo cobran caja y administración', () => {
    const cantina = { cobraCaja: true };
    expect(canCharge('equipo', cantina)).toBe(false);
    expect(canCharge('coordinacion', cantina)).toBe(false);
    expect(canCharge('caja', cantina)).toBe(true);
    expect(canCharge('admin', cantina)).toBe(true);
    expect(canCharge('equipo', { cobraCaja: false })).toBe(true);
  });

  it('con coordinación, la comida espera hasta que coordinación la manda a cocina', () => {
    const o = order([item(burger)]);
    expect(waitsCoord(o, { coordina: true })).toBe(true);
    expect(waitsCoord(o, { coordina: false })).toBe(false);
    expect(waitsCoord({ ...o, coordAt: T0 + 1 }, { coordina: true })).toBe(false);
    // lo que carga coordinación ya sale mandado
    const own = { id: 'o2', ...buildOrder({ jornada: '2026-12-05', staff: lucia, seq: 2, items: [item(burger)], lugar: 'mesa', mesa: 3, cliente: null, note: '', now: T0, useKitchen: true, coordinated: true }) };
    expect(own.coordAt).toBe(T0);
    expect(waitsCoord(own, { coordina: true })).toBe(false);
    // las bebidas no esperan
    expect(waitsCoord(order([item(coca)]), { coordina: true })).toBe(false);
  });
});

describe('tocar para marcar y desmarcar', () => {
  it('el primer toque agrega 1, el segundo lo saca (con notas y todo)', () => {
    const one = toggleInCart([], 'pizza');
    expect(one.map((l) => [l.pid, l.qty])).toEqual([['pizza', 1]]);
    expect(toggleInCart(one, 'pizza')).toEqual([]);
    const withNote = setLineNote(changeQty(one, one[0]!.key, 2), one[0]!.key, 'sin aceitunas');
    expect(toggleInCart(withNote, 'pizza')).toEqual([]);
  });
});

describe('entregado: a quién y quién', () => {
  it('deliverTarget según lugar y puesto', () => {
    expect(deliverTarget('mesa', 'mesas')).toBe('mesa');
    expect(deliverTarget('mesa', 'coordinacion')).toBe('mozo');
    expect(deliverTarget('mesa', 'cocina')).toBe('mozo');
    expect(deliverTarget('mesa', 'caja')).toBe('mozo');
    expect(deliverTarget('retirar', 'caja')).toBe('cliente');
    expect(deliverTarget('retirar', 'mesas')).toBe('cliente');
    expect(deliverTarget('caja', 'cocina')).toBe('cliente');
  });

  it('textos de botones y estado', () => {
    expect(DELIVER_BUTTON).toEqual({ mesa: 'Entregado en la mesa', mozo: 'Se lo di al mozo', cliente: 'Entregado al cliente' });
    const staff = [{ id: 'ana', name: 'Ana' }];
    const base = { prepAt: 1, readyAt: 2, deliveredAt: 3 };
    expect(statusText({ ...base, deliveredTo: 'mozo', deliveredBy: 'ana' }, staff)).toBe('Entregado al mozo · Ana');
    expect(statusText({ ...base, deliveredTo: 'mesa' }, staff)).toBe('Entregado en la mesa');
    expect(statusText({ ...base, deliveredTo: 'cliente', deliveredBy: 'nadie' }, staff)).toBe('Entregado al cliente');
    expect(statusText(base, staff)).toBe('Entregado'); // datos viejos
    expect(statusText({ readyAt: 2 }, staff)).toBe('Listo');
  });

  it('lugarLabel de un envío', () => {
    expect(lugarLabel({ lugar: 'retirar', mesa: null, cliente: 'Juan', envio: 'San Martín 1' })).toBe('🛵 Envío · Juan');
    expect(lugarLabel({ lugar: 'retirar', mesa: null, cliente: 'Juan' })).toBe('Para retirar · Juan');
  });
});
