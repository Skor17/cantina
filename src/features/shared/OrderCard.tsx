// Un pedido (comanda) dentro de una mesa: estado, ítems y acciones (entregar, anular, mostrar).
import { hhmm, minutesSince } from '../../domain/jornada';
import { DELIVER_BUTTON, canDeliver, canVoid, deliverTarget, isLate, lugarLabel, orderStatus, statusText } from '../../domain/orders';
import { money } from '../../domain/money';
import { METHOD_LABEL } from '../../domain/payments';
import type { Order, OrderStatus } from '../../domain/types';
import { fetchActivePaymentsOfOrder, fetchOthersOwed, markDelivered, voidOrder, voidOrderAndPayments } from '../../data/actions';
import { notify } from '../../lib/notify';
import { useCantina } from '../../data/store';
import { now } from '../../lib/clock';
import { Btn } from '../../ui/kit';
import { askText } from '../../lib/ask';

export const STATUS_CHIP: Record<OrderStatus, string> = {
  nuevo: 'bg-blue-100 text-blue-800',
  preparando: 'bg-orange-100 text-orange-800',
  listo: 'bg-green-100 text-green-800',
  entregado: 'bg-gray-200 text-gray-700',
  anulado: 'bg-red-100 text-red-800',
};

export async function askVoid(cid: string, o: Order, staffId: string): Promise<void> {
  const ask = (text: string) => askText(text, '', { ok: 'Anular pedido', placeholder: 'ej: se cargó mal' });
  // pedido abierto: solo se anula el pedido
  if (o.closedAt === null) {
    const reason = await ask(`¿Anular el pedido ${o.code}? Escribí el motivo:`);
    if (reason !== null) voidOrder(cid, o, staffId, reason.trim() || 'sin motivo');
    return;
  }
  // pedido ya cobrado: se anula también el cobro, para que lo vendido siga coincidiendo con la plata
  let found: Awaited<ReturnType<typeof fetchActivePaymentsOfOrder>>;
  try {
    found = await fetchActivePaymentsOfOrder(cid, o.id);
  } catch (e) {
    console.error(e);
    notify('No se pudo revisar el cobro de este pedido. Probá de nuevo con señal.', 'warn');
    return;
  }
  if (found.conPagos) {
    notify('Esta cuenta ya tiene pagos. Primero anulá esos pagos (dicen "Deuda · …").', 'warn');
    return;
  }
  const { payments } = found;
  if (payments.length === 0) {
    const reason = await ask(`¿Anular el pedido ${o.code}? Escribí el motivo:`);
    if (reason !== null) voidOrder(cid, o, staffId, reason.trim() || 'sin motivo');
    return;
  }
  const how = payments.map((p) => (p.method === 'cuenta' ? `${money(p.amount)} anotados a cuenta de ${p.deudor ?? 'un cliente'}` : `${money(p.amount)} en ${METHOD_LABEL[p.method].toLowerCase()}`)).join(' + ');
  const hayPlata = payments.some((p) => p.method !== 'cuenta');
  let text = `¿Anular el pedido ${o.code}? Ya está cobrado (${how}): se anula también el cobro${hayPlata ? ', así que devolvele la plata al cliente' : ''}.`;
  const sum = payments.reduce((s, p) => s + p.amount, 0);
  const others = payments.some((p) => p.orderIds.some((id) => id !== o.id)) ? await fetchOthersOwed(cid, o.id, payments).catch(() => 0) : 0;
  const vuelven = Math.min(others, Math.max(0, sum - o.total));
  if (vuelven > 0) text += ` Los otros pedidos de ${payments[0]!.label} vuelven a quedar para cobrar (${money(vuelven)}).`;
  const reason = await ask(`${text} Escribí el motivo:`);
  if (reason !== null) voidOrderAndPayments(cid, o, staffId, reason.trim() || 'sin motivo', payments.map((p) => p.id));
}

/** Dirección y teléfono de un envío a domicilio (no muestra nada si no es envío). */
export function EnvioLine({ o, className = 'text-sm font-semibold' }: { o: Pick<Order, 'envio' | 'tel'>; className?: string }) {
  if (!o.envio) return null;
  return (
    <div className={className}>
      🛵 {o.envio}
      {o.tel ? ` · 📞 ${o.tel}` : ''}
    </div>
  );
}

export function OrderCard({ order: o, onShow, showAlways = false }: { order: Order; onShow?: () => void; showAlways?: boolean }) {
  const { session, me, pendingIds, puesto, staff } = useCantina();
  const t = now();
  const to = deliverTarget(o.lugar, puesto);
  const status = orderStatus(o);
  const late = isLate(o, t);
  return (
    <article className="rounded-2xl bg-white p-3">
      <header className="flex items-center justify-between gap-2">
        <span className="text-lg font-extrabold">{o.code}</span>
        <span className="flex items-center gap-2">
          <span className={`text-sm ${late ? 'font-bold text-bad' : 'text-mut'}`}>
            {hhmm(o.sentAt)} · {minutesSince(o.sentAt, t)} min
          </span>
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${STATUS_CHIP[status]}`}>{statusText(o, staff)}</span>
        </span>
      </header>
      <EnvioLine o={o} />
      <ul className="my-2">
        {o.items.map((i, k) => (
          <li key={k}>
            <b>{i.qty}×</b> {i.name}
            {i.note && <span className="font-semibold text-warn"> · {i.note}</span>}
          </li>
        ))}
      </ul>
      {o.note && <div className="mb-2 rounded-lg bg-yellow-100 px-2 py-1">📝 {o.note}</div>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-mut">
          {o.byName}
          {pendingIds.has(o.id) && <b className="ml-2 text-warn">⏳ sin subir</b>}
        </span>
        <span className="flex gap-2">
          {status !== 'anulado' && canDeliver(o) && (
            <Btn variant="ok" onClick={() => me && markDelivered(session.cid, o, me.id, to)}>
              {DELIVER_BUTTON[to]}
            </Btn>
          )}
          {onShow && status !== 'anulado' && (showAlways || status === 'nuevo' || status === 'preparando') && (
            <Btn variant="ghost" onClick={onShow}>
              Mostrar
            </Btn>
          )}
          {me && canVoid(o, me.role) && (
            <Btn variant="gray" onClick={() => void askVoid(session.cid, o, me.id)}>
              Anular
            </Btn>
          )}
        </span>
      </div>
    </article>
  );
}

/** Pedido en pantalla completa: para mostrarlo o dictarlo en cocina cuando no hay señal. */
export function TicketView({ order: o, onClose }: { order: Order; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white p-5" onClick={onClose}>
      <p className="text-mut">Mostrale esta pantalla a cocina · tocá para cerrar</p>
      <div className="mt-2 text-6xl font-extrabold">{o.code}</div>
      <div className="text-3xl font-bold">{lugarLabel(o)}</div>
      <EnvioLine o={o} className="text-2xl font-semibold" />
      <ul className="mt-4 grid gap-2">
        {o.items.map((i, k) => (
          <li key={k} className="text-3xl">
            <b>{i.qty}×</b> {i.name}
            {i.note && <div className="text-2xl font-bold text-warn">📝 {i.note}</div>}
          </li>
        ))}
      </ul>
      {o.note && <div className="mt-4 rounded-xl bg-yellow-100 p-3 text-2xl">📝 {o.note}</div>}
      <p className="mt-6 text-mut">
        {o.byName} · {hhmm(o.sentAt)}
      </p>
    </div>
  );
}
