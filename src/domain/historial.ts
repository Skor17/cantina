// Historial de pedidos (Coordinación): todo lo que le pasó a cada pedido, con la hora, por si hay un reclamo.
// No se guarda nada nuevo: los pedidos y los cobros ya quedan registrados para siempre (nunca se borran);
// esto solo los ordena para leerlos.
import { lugarLabel } from './orders';
import { money } from './money';
import type { Order, Payment, Staff } from './types';

export interface Paso {
  at: number;
  icon: string;
  text: string;
  /** Algo que salió mal (anulado, cobro anulado): se pinta en rojo. */
  bad?: boolean;
}

const ENTREGA: Record<NonNullable<Order['deliveredTo']>, string> = {
  mozo: 'Entregado al mozo',
  mesa: 'Entregado en la mesa',
  cliente: 'Entregado al cliente',
};

const COMO: Record<Payment['method'], string> = {
  efectivo: 'en efectivo',
  transferencia: 'por transferencia',
  mp: 'por Mercado Pago',
  cuenta: 'a cuenta',
};

const mins = (from: number, to: number) => Math.max(0, Math.round((to - from) / 60_000));

/** Los pasos de un pedido, en orden de hora. `payments`: los cobros que lo incluyen (pueden ser de otro día). */
export function orderTimeline(o: Order, payments: Payment[], staff: Pick<Staff, 'id' | 'name'>[]): Paso[] {
  const name = (id?: string) => (id ? staff.find((s) => s.id === id)?.name : undefined);
  const pasos: Paso[] = [{ at: o.sentAt, icon: '🆕', text: `Lo cargó ${o.byName} (${o.code})` }];
  if (o.kitchen) {
    if (o.coordAt && o.coordAt > o.sentAt) pasos.push({ at: o.coordAt, icon: '📋', text: 'Coordinación lo mandó a cocina' });
    if (o.prepAt) pasos.push({ at: o.prepAt, icon: '🔥', text: 'Cocina empezó a prepararlo' });
    if (o.readyAt) pasos.push({ at: o.readyAt, icon: '✅', text: `Listo en cocina (${mins(o.sentAt, o.readyAt)} min desde que se pidió)` });
    if (o.deliveredAt) {
      const who = name(o.deliveredBy);
      const base = o.deliveredTo ? ENTREGA[o.deliveredTo] : 'Entregado';
      pasos.push({ at: o.deliveredAt, icon: '🍽️', text: who ? `${base} · lo marcó ${who}` : base });
    }
  }
  if (o.billAt) pasos.push({ at: o.billAt, icon: '🧾', text: 'Pidieron la cuenta' });
  for (const p of payments.filter((x) => x.orderIds.includes(o.id))) {
    const parte = p.orderIds.length > 1 ? ` (toda la cuenta de ${p.label})` : '';
    const text =
      p.method === 'cuenta'
        ? `Anotado a cuenta${p.deudor ? ` de ${p.deudor}` : ''}: ${money(p.amount)}${parte} · lo anotó ${p.byName}`
        : `Cobrado ${money(p.amount)} ${COMO[p.method]}${parte} · lo cobró ${p.byName}`;
    pasos.push({ at: p.at, icon: p.method === 'cuenta' ? '📒' : '💵', text });
    if (p.voidedAt) pasos.push({ at: p.voidedAt, icon: '✖', text: `Se anuló ese cobro de ${money(p.amount)}${name(p.voidedBy) ? ` · lo anuló ${name(p.voidedBy)}` : ''}`, bad: true });
  }
  if (o.voidedAt) {
    const who = name(o.voidedBy);
    pasos.push({ at: o.voidedAt, icon: '✖', text: `Anulado${who ? ` por ${who}` : ''}${o.voidReason ? `: ${o.voidReason}` : ''}`, bad: true });
  }
  return pasos.sort((a, b) => a.at - b.at);
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/**
 * Buscar en el historial: por número de mesa o de pedido ("5"), código ("L-14"), cliente, quién lo tomó,
 * producto, teléfono o nota.
 */
export function matchesSearch(o: Order, q: string): boolean {
  const t = norm(q.trim());
  if (!t) return true;
  if (/^\d+$/.test(t)) return o.mesa === Number(t) || o.seq === Number(t) || (o.tel ?? '').includes(t);
  const hay = norm(
    [o.code, lugarLabel(o), o.cliente ?? '', o.byName, o.tel ?? '', o.envio ?? '', o.note, ...o.items.map((i) => `${i.name} ${i.note}`)].join(' '),
  );
  return t.split(/\s+/).every((w) => hay.includes(w));
}
