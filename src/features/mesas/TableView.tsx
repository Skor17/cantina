// Una mesa abierta por dentro: sus pedidos (con su estado en cocina), la cuenta sumada, sumar otro
// pedido y cobrar y cerrar. Al cerrarla, la venta queda registrada en la jornada.
import { useState } from 'react';
import { hhmm, minutesSince } from '../../domain/jornada';
import { normalizeWhatsapp } from '../../domain/pedidoLink';
import { money } from '../../domain/money';
import { canCharge } from '../../domain/orders';
import { METHOD_LABEL, changeFor } from '../../domain/payments';
import { billLines } from '../../domain/tabs';
import type { Order } from '../../domain/types';
import { closeTab, requestBill, type PaymentPart } from '../../data/actions';
import { useCantina, useNow } from '../../data/store';
import { notify } from '../../lib/notify';
import { Btn, SectionTitle, Sheet } from '../../ui/kit';
import { OrderCard, TicketView } from '../shared/OrderCard';
import { CuentaSheet } from '../shared/Cuenta';
import { PayPanel } from '../shared/PayPanel';
import type { Dest } from './Composer';

/** `onAddOrder`: sin él (ej. al cobrar desde Hoy) no se ofrece sumar pedidos. Una venta en caja no suma pedidos. */
export function TableView({ tabKey, onClose, onAddOrder }: { tabKey: string; onClose: () => void; onAddOrder?: (d: Dest) => void }) {
  const { session, me, tabs, jornada, cantina, puesto } = useCantina();
  const [paying, setPaying] = useState(false);
  const [showing, setShowing] = useState<Order | null>(null);
  const [cuenta, setCuenta] = useState(false);
  const t = useNow(30_000);
  const tab = tabs.find((x) => x.key === tabKey);

  if (!tab) {
    return (
      <Overlay title="Mesa" onClose={onClose}>
        <p className="py-10 text-center text-mut">Esta mesa ya está cerrada (o se anularon sus pedidos).</p>
        <Btn big onClick={onClose}>
          Volver
        </Btn>
      </Overlay>
    );
  }

  const lines = billLines(tab.orders);
  const dest: Dest = { lugar: tab.lugar === 'retirar' ? 'retirar' : 'mesa', mesa: tab.mesa, cliente: tab.cliente, label: tab.label };
  const noKitchenScreen = cantina?.kitchenScreen === false;
  // con "solo la caja cobra", el mozo pide la cuenta y la caja la cobra
  const charges = !!me && canCharge(me.role, cantina);

  function close(parts: PaymentPart[]) {
    if (!me || !tab) return;
    closeTab(session.cid, { jornada, orderIds: tab.orders.map((o) => o.id), label: tab.label, lugar: tab.lugar, parts, by: me, practice: cantina?.practice === true, aRendir: puesto !== 'caja', alreadyClosed: tab.orders.filter((o) => o.closedAt !== null).map((o) => o.id) });
    const cash = parts.find((p) => p.method === 'efectivo');
    const change = cash?.received ? changeFor(cash.amount, cash.received) : 0;
    const how = parts.map((p) => METHOD_LABEL[p.method].toLowerCase() + (p.deudor ? ` (${p.deudor})` : '')).join(' + ');
    notify(`✔ ${tab.label} cerrada: ${money(tab.remaining)} (${how})${change ? ` · vuelto ${money(change)}` : ''}`, 'ok');
    setPaying(false);
    onClose();
  }

  return (
    <Overlay title={tab.label} subtitle={`${tab.envio ? `${tab.envio}${tab.tel ? ` · ${tab.tel}` : ''} · ` : ''}${tab.waiters.map((w) => w.name).join(', ')} · abierta hace ${minutesSince(tab.openedAt, t)} min`} onClose={onClose}>
      <SectionTitle>Pedidos</SectionTitle>
      <div className="grid gap-2">
        {tab.orders.map((o) => (
          <OrderCard key={o.id} order={o} onShow={() => setShowing(o)} showAlways={noKitchenScreen} />
        ))}
      </div>

      <SectionTitle>Cuenta</SectionTitle>
      <div className="rounded-2xl bg-white p-3">
        {lines.map((l) => (
          <div key={`${l.name}|${l.price}`} className="flex justify-between py-1">
            <span>
              <b>{l.qty}×</b> {l.name}
            </span>
            <span>{money(l.total)}</span>
          </div>
        ))}
        <div className="mt-2 flex justify-between border-t border-line pt-2 text-2xl font-extrabold">
          <span>Total</span>
          <span>{money(tab.total)}</span>
        </div>
        {tab.paid > 0 && (
          <div className="flex justify-between text-mut">
            <span>Ya pagado</span>
            <span>{money(tab.paid)}</span>
          </div>
        )}
        <div className="mt-1 text-right text-sm text-mut">desde las {hhmm(tab.openedAt)}</div>
      </div>

      <div className="mt-4 grid gap-2">
        {tab.lugar === 'retirar' && (
          <Btn big variant="ghost" onClick={() => avisarListo(tab, cantina?.name ?? 'la cantina')}>
            📲 Avisar por WhatsApp {tab.envio ? 'que salió el envío' : 'que está listo'}
          </Btn>
        )}
        {onAddOrder && tab.lugar !== 'caja' && (
          <Btn big variant="ghost" onClick={() => onAddOrder(dest)}>
            ＋ Agregar pedido
          </Btn>
        )}
        <Btn variant="ghost" onClick={() => setCuenta(true)}>
          🧾 Mostrar la cuenta
        </Btn>
        {tab.billAt && (
          <p className="rounded-2xl bg-yellow-100 p-3 text-center font-semibold">
            🧾 Cuenta pedida a las {hhmm(tab.billAt)}
            {charges ? '' : ' · la cobra la Caja'}
          </p>
        )}
        {charges ? (
          <Btn big onClick={() => setPaying(true)}>
            💵 Cobrar {money(tab.remaining)} y cerrar
          </Btn>
        ) : (
          !tab.billAt && (
            <Btn
              big
              onClick={() => {
                requestBill(session.cid, tab.orders);
                notify(`🧾 Cuenta de ${tab.label} pedida: ${money(tab.remaining)}. La cobra la Caja.`, 'ok');
              }}
            >
              🧾 Pedir la cuenta ({money(tab.remaining)})
            </Btn>
          )
        )}
      </div>
      {charges && tab.inKitchen > 0 && <p className="mt-2 text-center text-sm text-mut">Hay pedidos en cocina: se puede cobrar igual (se cierran cuando la cocina termine).</p>}

      <Sheet open={paying} onClose={() => setPaying(false)} title={`Cobrar ${tab.label}`}>
        <PayPanel amount={tab.remaining} confirmLabel={`Cobrar y cerrar ${tab.label}`} onConfirm={close} defaultDeudor={tab.cliente ?? ''} />
      </Sheet>
      {showing && <TicketView order={showing} onClose={() => setShowing(null)} />}
      {cuenta && <CuentaSheet label={tab.label} orders={tab.orders} paid={tab.paid} onClose={() => setCuenta(false)} />}
    </Overlay>
  );
}

/** Abre WhatsApp con el mensaje armado; se elige el chat del cliente (no hace falta guardar su teléfono). */
export function avisarListo(o: { cliente: string | null; envio?: string; tel?: string }, cantinaName: string): void {
  const hola = `¡Hola${o.cliente ? ` ${o.cliente}` : ''}!`;
  const text = o.envio ? `${hola} Tu pedido de ${cantinaName} ya salió para tu casa.` : `${hola} Tu pedido de ${cantinaName} ya está listo para retirar. ¡Te esperamos!`;
  // con teléfono se abre directo el chat del cliente; si no, WhatsApp pide elegirlo
  const to = o.tel ? normalizeWhatsapp(o.tel) : '';
  window.open(`https://wa.me/${to}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
}

export function Overlay({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-bg px-3 pb-10">
      <div className="sticky top-0 z-30 -mx-3 mb-2 flex h-14 items-center gap-2 bg-ink px-3 text-white">
        <button type="button" onClick={onClose} aria-label="Volver" className="h-11 w-11 text-2xl">
          ←
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-bold">{title}</div>
          {subtitle && <div className="truncate text-xs text-white/80">{subtitle}</div>}
        </div>
      </div>
      <div className="mx-auto max-w-2xl">{children}</div>
    </div>
  );
}
