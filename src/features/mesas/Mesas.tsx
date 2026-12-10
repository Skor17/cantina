// Puesto de mesas: las mesas abiertas (las mías o todas), abrir una nueva y los pedidos listos para
// llevar. La caja usa la misma pantalla viendo todas las mesas.
import { useState } from 'react';
import { minutesSince } from '../../domain/jornada';
import { money } from '../../domain/money';
import { DELIVER_BUTTON, deliverTarget, lugarLabel, orderStatus } from '../../domain/orders';
import type { Tab } from '../../domain/tabs';
import { markDelivered } from '../../data/actions';
import { useCantina, useNow } from '../../data/store';
import { usePersisted } from '../../lib/usePersisted';
import { Btn, Empty } from '../../ui/kit';
import { Composer, NewTableSheet, type Dest } from './Composer';
import { TableView } from './TableView';

export function Mesas({ defaultScope }: { defaultScope: 'mine' | 'all' }) {
  const { session, me, tabs: allTabs, orders, puesto } = useCantina();
  const tabs = allTabs.filter((t) => t.lugar === 'mesa');
  const [scope, setScope] = usePersisted<'mine' | 'all'>(`cantina-mesas-scope-${defaultScope}`, defaultScope);
  const [picking, setPicking] = useState(false);
  const [composer, setComposer] = useState<Dest | null>(null);
  const [openTab, setOpenTab] = useState<string | null>(null);
  const t = useNow(30_000);

  const isMine = (tab: Tab) => !!me && tab.waiters.some((w) => w.id === me.id);
  // las que pidieron la cuenta, primero
  const list = (scope === 'mine' ? tabs.filter(isMine) : tabs).sort((a, b) => Number(!!b.billAt) - Number(!!a.billAt));
  const ready = orders
    .filter((o) => o.lugar === 'mesa' && orderStatus(o) === 'listo' && (scope === 'all' || o.by === me?.id))
    .sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0));

  return (
    <div className="pb-6">
      {ready.length > 0 && (
        <div className="mb-3 grid gap-2 rounded-2xl border-2 border-ok bg-green-50 p-2">
          {ready.map((o) => (
            <div key={o.id} className="flex items-center gap-2">
              <span className="flex-1 font-semibold">
                ✅ <b>{lugarLabel(o)}</b> · {o.code} — LISTO
              </span>
              <Btn variant="ok" onClick={() => me && markDelivered(session.cid, o, me.id, deliverTarget(o.lugar, puesto))}>
                {DELIVER_BUTTON[deliverTarget(o.lugar, puesto)]}
              </Btn>
            </div>
          ))}
        </div>
      )}

      <Btn big onClick={() => setPicking(true)}>
        ＋ Nueva mesa
      </Btn>

      <div className="mt-4 mb-2 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1">
        {(['mine', 'all'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setScope(s)} className={`rounded-xl py-2 font-bold ${scope === s ? 'bg-ink text-white' : 'text-mut'}`}>
            {s === 'mine' ? `Mis mesas (${tabs.filter(isMine).length})` : `Todas (${tabs.length})`}
          </button>
        ))}
      </div>

      {!list.length && <Empty>{scope === 'mine' ? 'No tenés mesas abiertas.' : 'No hay mesas abiertas.'}</Empty>}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {list.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setOpenTab(tab.key)}
            className={`rounded-2xl border-2 p-3 text-left active:scale-[.97] ${tab.billAt ? 'border-naranja bg-yellow-50' : tab.ready ? 'border-ok bg-white' : 'border-line bg-white'}`}
          >
            <div className="text-xl font-extrabold">{tab.label}</div>
            {tab.billAt && <div className="text-sm font-bold text-warn">🧾 Pidió la cuenta</div>}
            <div className="text-lg font-bold">{money(tab.remaining)}</div>
            <div className="mt-1 text-sm">
              {tab.ready > 0 && <span className="mr-2 font-bold text-ok">✅ {tab.ready} listo</span>}
              {tab.inKitchen > 0 && <span className="text-warn">🔥 {tab.inKitchen} en cocina</span>}
            </div>
            <div className="mt-1 text-xs text-mut">
              {minutesSince(tab.openedAt, t)} min{scope === 'all' ? ` · ${tab.waiters.map((w) => w.name).join(', ')}` : ''}
            </div>
          </button>
        ))}
      </div>

      <NewTableSheet
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(d) => {
          setPicking(false);
          setComposer(d);
        }}
      />
      {openTab && (
        <TableView
          tabKey={openTab}
          onClose={() => setOpenTab(null)}
          onAddOrder={(d) => {
            setOpenTab(null);
            setComposer(d);
          }}
        />
      )}
      {composer && <Composer dest={composer} onClose={() => setComposer(null)} />}
    </div>
  );
}
