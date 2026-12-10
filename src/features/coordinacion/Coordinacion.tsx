// Coordinación: ve todos los pedidos de la jornada en un solo tablero. Si la cantina trabaja con coordinación
// (Más › Ajustes), los pedidos con comida le llegan primero a Coordinación, que los manda a cocina en el orden
// que conviene. Después controla lo que está en cocina, lo que está listo para entregar, los encargues y las
// cuentas pedidas (la plata la cobra Cantina / Caja).
import { hhmm, minutesSince } from '../../domain/jornada';
import { money } from '../../domain/money';
import { DELIVER_BUTTON, canVoid, deliverTarget, isLate, lugarLabel, orderStatus, statusText, waitsCoord } from '../../domain/orders';
import type { Order } from '../../domain/types';
import { markDelivered, sendToKitchen } from '../../data/actions';
import { useCantina, useNow } from '../../data/store';
import { notify } from '../../lib/notify';
import { Btn, Empty, SectionTitle } from '../../ui/kit';
import { pendingPickups } from '../caja/Venta';
import { EnvioLine, STATUS_CHIP, askVoid } from '../shared/OrderCard';

export function Coordinacion() {
  const { session, orders, olderPickups, tabs, cantina, staff } = useCantina();
  const t = useNow(30_000);
  const coordina = cantina?.coordina === true;
  const live = orders.filter((o) => !o.voidedAt);
  const porMandar = live.filter((o) => waitsCoord(o, cantina)).sort((a, b) => a.sentAt - b.sentAt);
  const enCocina = live
    .filter((o) => o.kitchen && !waitsCoord(o, cantina) && ['nuevo', 'preparando'].includes(orderStatus(o)))
    .sort((a, b) => (a.coordAt ?? a.sentAt) - (b.coordAt ?? b.sentAt));
  const listos = live.filter((o) => orderStatus(o) === 'listo').sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0));
  const retirar = [...olderPickups, ...pendingPickups(orders)];
  const cuentas = tabs.filter((x) => x.billAt);

  return (
    <div className="pb-6">
      <div className="grid grid-cols-4 gap-2 text-center">
        {coordina && <Counter n={porMandar.length} label="por mandar" tone="text-blue" />}
        <Counter n={enCocina.length} label="en cocina" tone="text-warn" />
        <Counter n={listos.length} label="listos" tone="text-ok" />
        <Counter n={cuentas.length} label="cuentas pedidas" tone="text-ink" />
        {!coordina && <Counter n={retirar.length} label="para retirar" tone="text-ink" />}
      </div>
      {!coordina && (
        <p className="mt-2 rounded-2xl bg-white p-3 text-sm text-mut">
          Los pedidos van directo a cocina. Si querés que pasen primero por Coordinación, prendelo en Más › Ajustes (lo hace Administración).
        </p>
      )}

      {coordina && (
        <>
          <SectionTitle>🆕 Por mandar a cocina ({porMandar.length})</SectionTitle>
          {!porMandar.length && <Empty>No hay pedidos esperando.</Empty>}
          <div className="grid gap-2 md:grid-cols-2">
            {porMandar.map((o) => (
              <Card key={o.id} order={o} now={t}>
                <Btn
                  variant="ok"
                  className="flex-1"
                  onClick={() => {
                    sendToKitchen(session.cid, o);
                    notify(`✔ ${lugarLabel(o)} (${o.code}) mandado a cocina`, 'ok');
                  }}
                >
                  Mandar a cocina ✔
                </Btn>
              </Card>
            ))}
          </div>
        </>
      )}

      <SectionTitle>✅ Listos para entregar ({listos.length})</SectionTitle>
      {!listos.length && <Empty>—</Empty>}
      <div className="grid gap-2 md:grid-cols-2">
        {listos.map((o) => (
          <Card key={o.id} order={o} now={t} deliver />
        ))}
      </div>

      <SectionTitle>🔥 En cocina ({enCocina.length})</SectionTitle>
      {!enCocina.length && <Empty>—</Empty>}
      <div className="grid gap-2 md:grid-cols-2">
        {enCocina.map((o) => (
          <Card key={o.id} order={o} now={t} />
        ))}
      </div>

      <SectionTitle>🧾 Cuentas pedidas ({cuentas.length})</SectionTitle>
      {cuentas.length ? (
        <div className="rounded-2xl bg-white">
          {cuentas.map((x) => (
            <div key={x.key} className="flex justify-between border-b border-line p-3 last:border-0">
              <span>
                <b>{x.label}</b> <span className="text-sm text-mut">· {x.waiters.map((w) => w.name).join(', ')} · {hhmm(x.billAt!)}</span>
              </span>
              <b>{money(x.remaining)}</b>
            </div>
          ))}
          <p className="p-3 pt-0 text-sm text-mut">Las cobra Cantina / Caja.</p>
        </div>
      ) : (
        <Empty>—</Empty>
      )}

      <SectionTitle>📦 Encargues y para retirar ({retirar.length})</SectionTitle>
      {retirar.length ? (
        <div className="rounded-2xl bg-white">
          {retirar.map((o) => (
            <div key={o.id} className="border-b border-line p-3 last:border-0">
              <div className="flex items-center justify-between gap-2">
                <b>{o.cliente ?? 'Sin nombre'}</b>
                <span className={`rounded-full px-3 py-1 text-sm font-bold ${STATUS_CHIP[orderStatus(o)]}`}>{statusText(o, staff)}</span>
              </div>
              <div className="text-sm text-mut">
                {o.code} · {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')} · {o.closedAt === null ? 'paga al retirar' : 'pagado'}
              </div>
              <EnvioLine o={o} />
              {o.note && <div className="text-sm font-semibold">📝 {o.note}</div>}
            </div>
          ))}
        </div>
      ) : (
        <Empty>—</Empty>
      )}
    </div>
  );
}

function Counter({ n, label, tone }: { n: number; label: string; tone: string }) {
  return (
    <div className="rounded-2xl bg-white p-2">
      <b className={`block text-3xl ${tone}`}>{n}</b>
      <span className="text-xs text-mut">{label}</span>
    </div>
  );
}

function Card({ order: o, now: t, deliver = false, children }: { order: Order; now: number; deliver?: boolean; children?: React.ReactNode }) {
  const { session, me, puesto, staff } = useCantina();
  const to = deliverTarget(o.lugar, puesto);
  const late = isLate(o, t);
  const st = orderStatus(o);
  return (
    <article className={`rounded-2xl border-l-8 bg-white p-3 ${st === 'listo' ? 'border-ok' : st === 'preparando' ? 'border-warn' : 'border-blue'}`}>
      <header className="flex items-start justify-between gap-2">
        <b className="text-lg">
          {lugarLabel(o)} · {o.code}
        </b>
        <span className={`text-sm whitespace-nowrap ${late ? 'font-bold text-bad' : 'text-mut'}`}>
          {hhmm(o.sentAt)} · {minutesSince(o.sentAt, t)} min
        </span>
      </header>
      <div className="text-sm text-mut">
        Tomó: {o.byName} · <span className={`rounded-full px-2 font-bold ${STATUS_CHIP[st]}`}>{statusText(o, staff)}</span>
      </div>
      <EnvioLine o={o} />
      <ul className="my-1">
        {o.items.map((i, k) => (
          <li key={k}>
            <b>{i.qty}×</b> {i.name}
            {i.note && <span className="font-semibold text-warn"> · {i.note}</span>}
          </li>
        ))}
      </ul>
      {o.note && <div className="mb-1 rounded-lg bg-yellow-100 px-2 py-1 text-sm">📝 {o.note}</div>}
      <div className="mt-2 flex gap-2">
        {children}
        {deliver && (
          <Btn
            variant="ok"
            className="flex-1"
            onClick={() => {
              if (!me) return;
              markDelivered(session.cid, o, me.id, to);
              notify(`✔ ${lugarLabel(o)} (${o.code}) entregado`, 'ok');
            }}
          >
            {DELIVER_BUTTON[to]}
          </Btn>
        )}
        {me && !deliver && canVoid(o, me.role) && (
          <Btn variant="gray" onClick={() => void askVoid(session.cid, o, me.id)}>
            Anular
          </Btn>
        )}
      </div>
    </article>
  );
}
