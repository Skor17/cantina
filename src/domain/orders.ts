import { minutesSince } from './jornada';
import type { Cantina, Lugar, Order, OrderItem, OrderStatus, Product, Puesto, Role, Staff } from './types';

/** Minutos a partir de los cuales un pedido sin terminar se marca como demorado. */
export const LATE_MIN = 10;

export const STATUS_LABEL: Record<OrderStatus, string> = {
  nuevo: 'Nuevo',
  preparando: 'En preparación',
  listo: 'Listo',
  entregado: 'Entregado',
  anulado: 'Anulado',
};

/** El estado visible es la marca más avanzada (las marcas nunca se borran). */
export function orderStatus(o: Pick<Order, 'prepAt' | 'readyAt' | 'deliveredAt' | 'voidedAt'>): OrderStatus {
  if (o.voidedAt) return 'anulado';
  if (o.deliveredAt) return 'entregado';
  if (o.readyAt) return 'listo';
  if (o.prepAt) return 'preparando';
  return 'nuevo';
}

export const needsKitchen = (items: Pick<OrderItem, 'station'>[]) => items.some((i) => i.station === 'cocina');
export const itemsTotal = (items: Pick<OrderItem, 'price' | 'qty'>[]) => items.reduce((s, i) => s + i.price * i.qty, 0);

export function isLate(o: Order, now: number): boolean {
  const st = orderStatus(o);
  return (st === 'nuevo' || st === 'preparando') && minutesSince(o.sentAt, now) >= LATE_MIN;
}

/** "Mesa 5", "Para retirar · Juan", "Caja · Ana", "Venta en caja" */
export function lugarLabel(o: Pick<Order, 'lugar' | 'mesa' | 'cliente'> & { envio?: string }): string {
  if (o.lugar === 'mesa') return `Mesa ${o.mesa ?? '?'}`;
  if (o.lugar === 'retirar' && o.envio) return `🛵 Envío · ${o.cliente ?? ''}`.trim().slice(0, 60);
  if (o.lugar === 'retirar') return `Para retirar · ${o.cliente ?? ''}`.trim();
  return o.cliente ? `Caja · ${o.cliente}` : 'Venta en caja';
}

export type DeliveredTo = NonNullable<Order['deliveredTo']>;

/** A quién se le entrega según el lugar y el puesto desde donde se toca "Entregado". */
export function deliverTarget(lugar: Lugar, puesto: Puesto): DeliveredTo {
  if (lugar === 'mesa') return puesto === 'mesas' ? 'mesa' : 'mozo';
  return 'cliente';
}

export const DELIVER_BUTTON: Record<DeliveredTo, string> = {
  mesa: 'Entregado en la mesa',
  mozo: 'Se lo di al mozo',
  cliente: 'Entregado al cliente',
};

const DELIVERED_CHIP: Record<DeliveredTo, string> = {
  mozo: 'Entregado al mozo',
  mesa: 'Entregado en la mesa',
  cliente: 'Entregado al cliente',
};

/** Texto del estado de un pedido. Si está entregado, dice a quién y quién lo marcó (si se sabe). */
export function statusText(o: Pick<Order, 'prepAt' | 'readyAt' | 'deliveredAt' | 'voidedAt' | 'deliveredTo' | 'deliveredBy'>, staff: Pick<Staff, 'id' | 'name'>[] = []): string {
  const st = orderStatus(o);
  if (st !== 'entregado') return STATUS_LABEL[st];
  const base = o.deliveredTo ? DELIVERED_CHIP[o.deliveredTo] : STATUS_LABEL.entregado;
  const who = o.deliveredBy ? staff.find((s) => s.id === o.deliveredBy)?.name : undefined;
  return who ? `${base} · ${who}` : base;
}

// ---------- Carrito ----------

/** Una línea del pedido en armado. El mismo producto puede ir en dos líneas si tienen notas distintas. */
export interface CartLine {
  key: string;
  pid: string;
  qty: number;
  note: string;
}

const lineKey = () => Math.random().toString(36).slice(2, 10);

export function addToCart(cart: CartLine[], pid: string): CartLine[] {
  const i = cart.findIndex((l) => l.pid === pid && !l.note);
  if (i >= 0) return cart.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l));
  return [...cart, { key: lineKey(), pid, qty: 1, note: '' }];
}

/** Tocar un producto en la carta: si no está, lo agrega (1); si ya está, lo saca. Las cantidades se ajustan en "Ver pedido". */
export function toggleInCart(cart: CartLine[], pid: string): CartLine[] {
  return cart.some((l) => l.pid === pid) ? cart.filter((l) => l.pid !== pid) : addToCart(cart, pid);
}

export function changeQty(cart: CartLine[], key: string, delta: number): CartLine[] {
  return cart.map((l) => (l.key === key ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0);
}

export function setLineNote(cart: CartLine[], key: string, note: string): CartLine[] {
  return cart.map((l) => (l.key === key ? { ...l, note: note.slice(0, 80) } : l));
}

export function qtyByProduct(cart: CartLine[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of cart) out[l.pid] = (out[l.pid] ?? 0) + l.qty;
  return out;
}

/**
 * Convierte el carrito en ítems con el precio de ese momento. Lo que se agotó o se dio de baja
 * mientras se armaba el pedido queda afuera y se informa en `removed` para avisar.
 * `isOut` permite sumar el agotado por stock (se calcula aparte, ver stock.ts).
 */
export function cartToItems(
  cart: CartLine[],
  products: Record<string, Product>,
  isOut: (p: Product) => boolean = (p) => p.out,
): { items: OrderItem[]; removed: string[] } {
  const items: OrderItem[] = [];
  const removed: string[] = [];
  for (const l of cart) {
    const p = products[l.pid];
    if (!p || !p.active || isOut(p)) {
      removed.push(p ? p.name : 'un producto que ya no está');
      continue;
    }
    items.push({ pid: p.id, name: p.name, price: p.price, qty: l.qty, cat: p.cat, station: p.station, note: l.note.trim() });
  }
  return { items, removed };
}

// ---------- Numeración sin servidor ----------

/**
 * Próximo número de pedido de una persona en la jornada. Se calcula en el celular (funciona sin
 * señal): el mayor número propio que ya conoce este dispositivo, o el último guardado localmente.
 */
export function nextSeq(orders: Pick<Order, 'by' | 'jornada' | 'seq'>[], staffId: string, jornada: string, lastLocal = 0): number {
  let max = lastLocal;
  for (const o of orders) if (o.by === staffId && o.jornada === jornada && o.seq > max) max = o.seq;
  return max + 1;
}

export const orderCode = (letter: string, seq: number) => `${letter}-${seq}`;

export interface NewOrderInput {
  jornada: string;
  staff: Pick<Staff, 'id' | 'name' | 'letter'>;
  seq: number;
  items: OrderItem[];
  lugar: Lugar;
  mesa: number | null;
  cliente: string | null;
  note: string;
  now: number;
  /** La cocina usa la pantalla de pedidos (ajuste de la cantina). */
  useKitchen?: boolean;
  /** La cantina está en modo práctica. */
  practice?: boolean;
  /** Lo carga Coordinación (con coordinación prendida): va directo a cocina, sin esperar. */
  coordinated?: boolean;
}

export function buildOrder(input: NewOrderInput): Omit<Order, 'id'> {
  const kitchen = input.useKitchen !== false && needsKitchen(input.items);
  const order: Omit<Order, 'id'> = {
    jornada: input.jornada,
    code: orderCode(input.staff.letter, input.seq),
    seq: input.seq,
    lugar: input.lugar,
    mesa: input.lugar === 'mesa' ? input.mesa : null,
    cliente: input.cliente,
    note: input.note.trim().slice(0, 200),
    items: input.items,
    total: itemsTotal(input.items),
    kitchen,
    by: input.staff.id,
    byName: input.staff.name,
    sentAt: input.now,
    done: false,
    closedAt: null,
  };
  // sin nada para cocinar (bebidas, helados), o si la cocina no usa la app: se entrega en el momento
  if (!kitchen) {
    order.readyAt = input.now;
    order.deliveredAt = input.now;
    order.done = true;
  }
  // la venta directa en la caja se cobra en el momento: nace cerrada (si tiene comida, igual pasa por cocina)
  if (input.lugar === 'caja') {
    order.closedAt = input.now;
    order.closedBy = input.staff.id;
  }
  if (input.practice) order.practice = true;
  if (kitchen && input.coordinated) order.coordAt = input.now;
  return order;
}

// ---------- Qué puede hacer cada uno (espejo de firestore.rules, para mostrar los botones) ----------

export const isCajaRole = (role: Role) => role === 'caja' || role === 'admin';

/** Puede mandar pedidos a cocina cuando la cantina trabaja con coordinación. */
export const isCoordRole = (role: Role) => role === 'coordinacion' || isCajaRole(role);

/** Puede cobrar: con "solo la caja cobra" (lo normal en el Poli), solo Cantina / Caja y Administración. */
export const canCharge = (role: Role, cantina: Pick<Cantina, 'cobraCaja'> | null) => isCajaRole(role) || cantina?.cobraCaja === false;

/** Con coordinación prendida, un pedido con comida espera que Coordinación lo mande a cocina. */
export const waitsCoord = (o: Order, cantina: Pick<Cantina, 'coordina'> | null) =>
  cantina?.coordina === true && o.kitchen && !o.coordAt && orderStatus(o) === 'nuevo';

export const canStart = (o: Order) => o.kitchen && orderStatus(o) === 'nuevo';

export function canMarkReady(o: Order): boolean {
  const st = orderStatus(o);
  return o.kitchen && (st === 'nuevo' || st === 'preparando');
}

/** Lo listo lo entrega cualquiera. Desde cocina también se puede entregar en mano algo no marcado listo. */
export function canDeliver(o: Order, fromKitchen = false): boolean {
  const st = orderStatus(o);
  return st === 'listo' || (fromKitchen && (st === 'nuevo' || st === 'preparando'));
}

/**
 * Anular: un pedido abierto que todavía no se entregó lo anula cualquiera del equipo (se equivocaron,
 * cocina no puede hacerlo). Lo ya entregado o cobrado involucra plata: solo caja u organizadora.
 */
export function canVoid(o: Order, role: Role): boolean {
  if (orderStatus(o) === 'anulado') return false;
  if (isCajaRole(role)) return true;
  return o.closedAt === null && !o.deliveredAt;
}
