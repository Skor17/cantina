// Historial de pedidos (Coordinación, y la Caja en Más): todos los pedidos de un día, con lo que le pasó a cada
// uno y a qué hora (quién lo tomó, cuándo salió de cocina, a quién se entregó, cómo se cobró, si se anuló y por
// qué). Sirve para responder un reclamo. No guarda nada nuevo: los pedidos y cobros ya quedan registrados y
// nunca se borran. Desde la Caja, además, se puede cobrar lo que quedó sin cobrar de un día anterior (por
// ejemplo, una venta a la que se le anuló el cobro para corregirlo y no se volvió a cobrar).
import { useEffect, useMemo, useState } from 'react';
import { matchesSearch, orderTimeline } from '../../domain/historial';
import { formatJornada, hhmm, isValidJornada, shiftJornada } from '../../domain/jornada';
import { money } from '../../domain/money';
import { lugarLabel, orderStatus, statusText } from '../../domain/orders';
import { METHOD_LABEL } from '../../domain/payments';
import { openTabs, type Tab } from '../../domain/tabs';
import type { Order, Payment, Staff } from '../../domain/types';
import { closeTab, fetchJornada, fetchPaymentsOfOrders, refreshResumen, type PaymentPart } from '../../data/actions';
import { useCantina } from '../../data/store';
import { notify } from '../../lib/notify';
import { Btn, Empty, Sheet, inputClass } from '../../ui/kit';
import { EnvioLine, STATUS_CHIP } from '../shared/OrderCard';
import { PayPanel } from '../shared/PayPanel';

interface Dia {
  dia: string;
  orders: Order[];
  payments: Payment[];
}

/** Lo sin cobrar de un día anterior que no aparece en otro lado (los encargues sin pagar están en Vender). */
const cobrableAca = (t: Tab) => t.remaining > 0 && !(t.lugar === 'retirar' && t.orders.every((o) => o.closedAt === null));

/** `cobrar`: la Caja puede cobrar lo que quedó sin cobrar de días anteriores. */
export function Historial({ cobrar = false }: { cobrar?: boolean }) {
  const { session, cantina, staff, orders, payments, jornada } = useCantina();
  const [reload, setReload] = useState(0);
  const [cobrando, setCobrando] = useState<Tab | null>(null);
  const [dia, setDia] = useState(jornada);
  const [q, setQ] = useState('');
  const [soloAnulados, setSoloAnulados] = useState(false);
  const [otro, setOtro] = useState<Dia | null>(null);
  const [error, setError] = useState(false);
  const esHoy = dia === jornada;
  const practice = cantina?.practice === true;

  // otro día: se trae una vez (sin señal, lo que haya guardado en el celular)
  useEffect(() => {
    if (esHoy) return;
    let alive = true;
    setError(false);
    fetchJornada(session.cid, dia).then(
      (r) => alive && setOtro({ dia, ...r }),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
  }, [dia, esHoy, session.cid, reload]);

  const visible = <T extends { practice?: boolean }>(list: T[]) => list.filter((x) => (x.practice === true) === practice);
  const data = esHoy ? { orders, payments } : otro?.dia === dia ? { orders: visible(otro.orders), payments: visible(otro.payments) } : null;
  const list = (data?.orders ?? []).filter((o) => matchesSearch(o, q) && (!soloAnulados || o.voidedAt)).sort((a, b) => b.sentAt - a.sentAt);
  const anulados = (data?.orders ?? []).filter((o) => o.voidedAt).length;
  // lo que quedó sin cobrar ese día (mesas abiertas, o ventas con el cobro anulado)
  const sinCobrar = useMemo(() => {
    const map = new Map<string, Tab>();
    if (data) for (const t of openTabs(data.orders, data.payments)) for (const o of t.orders) map.set(o.id, t);
    return map;
  }, [data]);

  return (
    <div className="pb-6">
      <p className="mb-2 text-sm text-mut">Todo lo que pasó con cada pedido, con la hora. Tocá un pedido para ver el detalle.</p>
      <div className="flex items-center gap-2">
        <Btn variant="ghost" aria-label="Día anterior" onClick={() => setDia(shiftJornada(dia, -1))}>
          ◀
        </Btn>
        <input
          type="date"
          aria-label="Día"
          className={`${inputClass} flex-1 text-center`}
          value={dia}
          max={jornada}
          onChange={(e) => isValidJornada(e.target.value) && e.target.value <= jornada && setDia(e.target.value)}
        />
        <Btn variant="ghost" aria-label="Día siguiente" disabled={esHoy} onClick={() => setDia(shiftJornada(dia, 1))}>
          ▶
        </Btn>
      </div>
      <input
        className={`${inputClass} mt-2`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar: mesa, cliente, mozo, producto, código…"
        aria-label="Buscar en el historial"
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <b>
          {esHoy ? 'Hoy' : formatJornada(dia)}
          {data && (
            <span className="font-normal text-mut">
              {' · '}
              {list.length !== data.orders.length && `${list.length} de `}
              {data.orders.length === 1 ? '1 pedido' : `${data.orders.length} pedidos`}
            </span>
          )}
        </b>
        <button
          type="button"
          onClick={() => setSoloAnulados(!soloAnulados)}
          className={`rounded-full border-2 px-3 py-1 text-sm font-bold ${soloAnulados ? 'border-bad bg-red-100 text-bad' : 'border-line bg-white text-mut'}`}
        >
          Solo anulados ({anulados})
        </button>
      </div>

      <div className="mt-3 grid gap-2">
        {!data && <Empty>{error ? 'No se pudo cargar ese día. ¿Hay señal?' : 'Cargando…'}</Empty>}
        {data && !list.length && <Empty>{q.trim() || soloAnulados ? 'No se encontró ningún pedido así.' : 'No hay pedidos ese día.'}</Empty>}
        {data &&
          list.map((o) => {
            const tab = sinCobrar.get(o.id);
            return <Fila key={o.id} o={o} payments={data.payments} staff={staff} tab={tab} onCobrar={cobrar && !esHoy && tab && cobrableAca(tab) ? () => setCobrando(tab) : undefined} />;
          })}
      </div>
      {cobrando && (
        <CobrarSheet
          tab={cobrando}
          dia={dia}
          onClose={() => setCobrando(null)}
          onDone={() => {
            setCobrando(null);
            setReload((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

function Fila({ o, payments, staff, tab, onCobrar }: { o: Order; payments: Payment[]; staff: Staff[]; tab?: Tab; onCobrar?: () => void }) {
  const st = orderStatus(o);
  const [open, setOpen] = useState(false);
  return (
    <article className={`rounded-2xl bg-white ${o.voidedAt ? 'opacity-80' : ''}`}>
      <button type="button" className="w-full p-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <div className="flex items-start justify-between gap-2">
          <b>
            {hhmm(o.sentAt)} · {lugarLabel(o)} · {o.code}
          </b>
          <span className={`rounded-full px-2 text-sm font-bold whitespace-nowrap ${STATUS_CHIP[st]}`}>{statusText(o, staff)}</span>
        </div>
        <div className="text-sm text-mut">
          {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')} · {money(o.total)} · tomó {o.byName}
        </div>
        {tab && (
          <div className="text-sm font-bold text-brand">
            Sin cobrar: {money(tab.remaining)}
            {tab.orders.length > 1 ? ` (toda la cuenta de ${tab.label})` : ''}
          </div>
        )}
      </button>
      {open && (
        <div className="border-t border-line px-3 pt-2 pb-3">
          <ol className="grid gap-1">
            {orderTimeline(o, payments, staff).map((p, k) => (
              <li key={k} className={`flex gap-2 ${p.bad ? 'font-semibold text-bad' : ''}`}>
                <span className="w-12 flex-none text-mut tabular-nums">{hhmm(p.at)}</span>
                <span>
                  {p.icon} {p.text}
                </span>
              </li>
            ))}
          </ol>
          {o.items.some((i) => i.note) && (
            <ul className="mt-2 text-sm">
              {o.items
                .filter((i) => i.note)
                .map((i, k) => (
                  <li key={k}>
                    {i.qty}× {i.name}: <b>{i.note}</b>
                  </li>
                ))}
            </ul>
          )}
          {o.note && <div className="mt-2 rounded-lg bg-yellow-100 px-2 py-1 text-sm">📝 {o.note}</div>}
          <EnvioLine o={o} />
          {onCobrar && tab && (
            <Btn big className="mt-3 w-full" onClick={onCobrar}>
              💵 Cobrar {money(tab.remaining)}
            </Btn>
          )}
        </div>
      )}
    </article>
  );
}

/**
 * Cobrar algo que quedó sin cobrar de un día anterior. Antes revisa los cobros de esos pedidos de todos los
 * días (por si ya se cobró otro día). El cobro queda en el día de la venta, y se recalcula el resumen de ese día.
 */
function CobrarSheet({ tab, dia, onClose, onDone }: { tab: Tab; dia: string; onClose: () => void; onDone: () => void }) {
  const { session, me, cantina, puesto } = useCantina();
  const [falta, setFalta] = useState<number | 'error' | null>(null);
  const ids = tab.orders.map((o) => o.id).join(',');

  useEffect(() => {
    let alive = true;
    setFalta(null);
    fetchPaymentsOfOrders(session.cid, ids.split(',')).then(
      (pays) => alive && setFalta(openTabs(tab.orders, pays).find((t) => t.key === tab.key)?.remaining ?? 0),
      () => alive && setFalta('error'),
    );
    return () => {
      alive = false;
    };
  }, [session.cid, ids, tab]);

  function pay(parts: PaymentPart[]) {
    if (!me || typeof falta !== 'number') return;
    // cuando el cobro quedó guardado, se recalcula el resumen de ese día (reportes)
    void closeTab(session.cid, {
      jornada: dia,
      orderIds: tab.orders.map((o) => o.id),
      label: tab.label,
      lugar: tab.lugar,
      parts,
      by: me,
      practice: cantina?.practice === true,
      aRendir: puesto !== 'caja',
      alreadyClosed: tab.orders.filter((o) => o.closedAt !== null).map((o) => o.id),
    }).then(() => refreshResumen(session.cid, dia).catch(() => undefined));
    notify(`✔ ${tab.label} del ${formatJornada(dia)} cobrado: ${money(falta)} (${parts.map((p) => METHOD_LABEL[p.method].toLowerCase()).join(' + ')})`, 'ok');
    onDone();
  }

  return (
    <Sheet open onClose={onClose} title={`Cobrar ${tab.label}`}>
      <p className="mb-3 text-sm text-mut">
        Es del {formatJornada(dia)}: el cobro queda en ese día (así las cuentas de ese día dan bien) y queda registrado que lo cobraste vos.
      </p>
      {falta === null && <Empty>Revisando si ya se cobró…</Empty>}
      {falta === 'error' && <Empty>No se pudo revisar (¿hay señal?). Probá de nuevo.</Empty>}
      {falta === 0 && <Empty>Esto ya está cobrado.</Empty>}
      {typeof falta === 'number' && falta > 0 && (
        <PayPanel amount={falta} confirmLabel={`Cobrar ${tab.label}`} onConfirm={pay} defaultDeudor={tab.cliente ?? ''} />
      )}
    </Sheet>
  );
}
