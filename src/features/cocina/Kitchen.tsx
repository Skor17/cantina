// Tablero de cocina: Nuevos → En preparación → Listos. Solo muestra lo que hay que cocinar (las bebidas
// y productos "directos" los entrega quien los vende). Pantalla siempre encendida y aviso sonoro.
import { useEffect, useState } from 'react';
import { compareProducts } from '../../domain/categories';
import { hhmm, minutesSince } from '../../domain/jornada';
import { DELIVER_BUTTON, canDeliver, canMarkReady, canStart, canVoid, deliverTarget, isLate, lugarLabel, orderStatus, waitsCoord } from '../../domain/orders';
import type { Order } from '../../domain/types';
import { markDelivered, markStage, setProductOut } from '../../data/actions';
import { useCantina, useNow } from '../../data/store';
import { audioReady, isSoundOn, keepAwake, setSound, unlockAudio } from '../../lib/alerts';
import { Btn, Empty, Sheet } from '../../ui/kit';
import { FaltanteSheet } from '../shared/Faltante';
import { EnvioLine, askVoid } from '../shared/OrderCard';

type Col = 'nuevo' | 'preparando' | 'listo';
const COLS: Array<{ id: Col; title: string }> = [
  { id: 'nuevo', title: '🆕 Nuevos' },
  { id: 'preparando', title: '🔥 En preparación' },
  { id: 'listo', title: '✅ Listos' },
];

export function Kitchen() {
  const { orders, sync, cantina } = useCantina();
  const [tab, setTab] = useState<Col>('nuevo');
  const [stockOpen, setStockOpen] = useState(false);
  const [faltaOpen, setFaltaOpen] = useState(false);
  const [soundOk, setSoundOk] = useState(() => isSoundOn() && audioReady());
  const t = useNow(30_000);

  useEffect(() => {
    keepAwake(true);
    return () => keepAwake(false);
  }, []);

  // con coordinación, la cocina ve solo lo que Coordinación ya mandó (en el orden en que lo mandó)
  const waiting = orders.filter((o) => !o.done && waitsCoord(o, cantina)).length;
  const active = orders
    .filter((o) => o.kitchen && !o.done && !waitsCoord(o, cantina))
    .sort((a, b) => (a.coordAt ?? a.sentAt) - (b.coordAt ?? b.sentAt));
  const byCol = (c: Col) => active.filter((o) => orderStatus(o) === c);

  return (
    <div className="pb-6">
      {!sync.connected && (
        <div className="mb-2 rounded-2xl bg-bad p-3 font-bold text-white">
          📵 SIN CONEXIÓN — puede haber pedidos que todavía no llegaron. Pedí a los mozos que los canten.
        </div>
      )}
      {!soundOk && (
        <button
          type="button"
          onClick={() => {
            unlockAudio();
            setSound(true);
            setSoundOk(true);
          }}
          className="mb-2 w-full rounded-2xl bg-yellow-100 p-3 font-bold"
        >
          🔕 Sonido apagado · tocá para activar el aviso de pedidos nuevos
        </button>
      )}
      {waiting > 0 && (
        <p className="mb-2 rounded-2xl bg-blue-50 p-3 font-semibold text-blue">
          ⏳ {waiting === 1 ? 'Hay 1 pedido esperando' : `Hay ${waiting} pedidos esperando`} que Coordinación {waiting === 1 ? 'lo mande' : 'los mande'} a cocina.
        </p>
      )}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Btn variant="ghost" onClick={() => setStockOpen(true)}>
          🚫 Agotados
        </Btn>
        <Btn variant="ghost" onClick={() => setFaltaOpen(true)}>
          📝 Avisar faltante
        </Btn>
      </div>

      {/* celular: pestañas; tablet o compu: tres columnas */}
      <div className="mb-2 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 md:hidden">
        {COLS.map((c) => (
          <button key={c.id} type="button" onClick={() => setTab(c.id)} className={`rounded-xl py-2 text-sm font-bold ${tab === c.id ? 'bg-ink text-white' : 'text-mut'}`}>
            {c.title} ({byCol(c.id).length})
          </button>
        ))}
      </div>
      <div className="grid items-start gap-3 md:grid-cols-3">
        {COLS.map((c) => (
          <section key={c.id} className={tab === c.id ? '' : 'hidden md:block'}>
            <h2 className="mb-2 hidden text-sm font-bold tracking-wide text-mut uppercase md:block">
              {c.title} ({byCol(c.id).length})
            </h2>
            {byCol(c.id).map((o) => (
              <Ticket key={o.id} order={o} now={t} />
            ))}
            {!byCol(c.id).length && <Empty>—</Empty>}
          </section>
        ))}
      </div>
      <StockSheet open={stockOpen} onClose={() => setStockOpen(false)} />
      <FaltanteSheet open={faltaOpen} onClose={() => setFaltaOpen(false)} />
    </div>
  );
}

function Ticket({ order: o, now: t }: { order: Order; now: number }) {
  const { session, me, productsById, puesto } = useCantina();
  const to = deliverTarget(o.lugar, puesto);
  const late = isLate(o, t);
  const cook = o.items.filter((i) => i.station === 'cocina');
  const direct = o.items.filter((i) => i.station === 'directo');
  const status = orderStatus(o);

  return (
    <article className={`mb-2 rounded-2xl border-l-8 bg-white p-3 ${status === 'listo' ? 'border-ok' : status === 'preparando' ? 'border-warn' : 'border-blue'}`}>
      <header className="flex items-start justify-between gap-2">
        <div className="text-2xl font-extrabold">
          {o.code} · {lugarLabel(o)}
        </div>
        <span className={`text-sm whitespace-nowrap ${late ? 'font-bold text-bad' : 'text-mut'}`}>
          {hhmm(o.sentAt)} · {minutesSince(o.sentAt, t)} min
        </span>
      </header>
      <EnvioLine o={o} />
      <div className="text-sm text-mut">Tomó: {o.byName}</div>
      <ul className="my-2 grid gap-1">
        {cook.map((i, k) => (
          <li key={k} className="text-xl">
            <b>{i.qty}×</b> {i.name}
            {productsById[i.pid]?.desc && i.cat.toLowerCase().includes('combo') && <div className="text-base text-mut">{productsById[i.pid]!.desc}</div>}
            {i.note && <div className="rounded-lg bg-yellow-100 px-2 text-lg font-bold">📝 {i.note}</div>}
          </li>
        ))}
      </ul>
      {direct.length > 0 && <div className="text-sm text-mut">+ {direct.map((i) => `${i.qty}× ${i.name}`).join(', ')} (se entrega directo)</div>}
      {o.note && <div className="my-2 rounded-lg bg-yellow-100 px-2 py-1 font-semibold">📝 {o.note}</div>}
      <div className="mt-2 flex gap-2">
        {canStart(o) && (
          <Btn variant="warn" className="flex-1" onClick={() => markStage(session.cid, o, 'prepAt')}>
            Empezar
          </Btn>
        )}
        {canMarkReady(o) && (
          <Btn variant="ok" className="flex-1" onClick={() => markStage(session.cid, o, 'readyAt')}>
            Listo ✔
          </Btn>
        )}
        {status === 'listo' && canDeliver(o, true) && (
          <Btn variant="blue" className="flex-1" onClick={() => me && markDelivered(session.cid, o, me.id, to)}>
            {DELIVER_BUTTON[to]}
          </Btn>
        )}
        {me && canVoid(o, me.role) && (
          <Btn variant="gray" onClick={() => void askVoid(session.cid, o, me.id)}>
            Anular
          </Btn>
        )}
      </div>
    </article>
  );
}

function StockSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, products } = useCantina();
  const list = products.filter((p) => p.active).sort(compareProducts);
  return (
    <Sheet open={open} onClose={onClose} title="Agotados">
      <p className="mb-3 text-mut">Tocá un producto para marcarlo agotado (o habilitarlo de nuevo). Los mozos y la caja lo ven al instante.</p>
      <div className="flex flex-wrap gap-2">
        {list.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setProductOut(session.cid, p, !p.out)}
            className={`rounded-full border-2 px-4 py-3 font-semibold ${p.out ? 'border-bad bg-red-100 text-bad' : 'border-line bg-white'}`}
          >
            {p.name}
            {p.out ? ' · AGOTADO' : ''}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
