// "Mi caja": lo que cobró cada uno en la jornada (mesa por mesa) y cuánto efectivo tiene que rendir.
// "Mis mesas": lo que pidió el mozo en cada mesa en el día; queda aunque la mesa ya se haya cobrado.
import { useState } from 'react';
import { hhmm } from '../../domain/jornada';
import { money } from '../../domain/money';
import { STATUS_LABEL, lugarLabel, orderStatus } from '../../domain/orders';
import { METHOD_LABEL, paidByOrder } from '../../domain/payments';
import type { Order } from '../../domain/types';
import { useCantina } from '../../data/store';
import { Empty, SectionTitle } from '../../ui/kit';
import { CuentaSheet } from '../shared/Cuenta';

/** Lo que pedí en cada mesa hoy (abiertas y cobradas). Con "solo la caja cobra", reemplaza a "Mi caja". */
export function MisMesas() {
  const { me, orders, tabs, payments } = useCantina();
  const [verCuenta, setVerCuenta] = useState<string | null>(null);
  const mine = orders.filter((o) => o.by === me?.id && !o.voidedAt);
  const groups = new Map<string, Order[]>();
  for (const o of [...mine].sort((a, b) => a.sentAt - b.sentAt)) {
    const k = lugarLabel(o);
    groups.set(k, [...(groups.get(k) ?? []), o]);
  }
  const total = mine.reduce((s, o) => s + o.total, 0);
  const myOpen = tabs.filter((t) => t.waiters.some((w) => w.id === me?.id));

  return (
    <div className="pb-6">
      <div className="rounded-2xl bg-white p-4 text-center">
        <div className="text-sm text-mut">Pediste hoy</div>
        <div className="text-4xl font-extrabold">{money(total)}</div>
        <div className="mt-1 text-sm text-mut">La plata la cobra Cantina / Caja: vos pedís la cuenta desde la mesa.</div>
      </div>
      {myOpen.length > 0 && (
        <p className="mt-3 rounded-2xl bg-orange-50 p-3 font-semibold text-warn">
          Te quedan {myOpen.length} {myOpen.length === 1 ? 'mesa abierta' : 'mesas abiertas'} por {money(myOpen.reduce((s, t) => s + t.remaining, 0))}
          {myOpen.some((t) => !t.billAt) ? ' (acordate de pedir la cuenta).' : '.'}
        </p>
      )}
      <SectionTitle>Lo que pedí en cada mesa</SectionTitle>
      {!groups.size && <Empty>Todavía no tomaste pedidos hoy.</Empty>}
      <div className="grid gap-2">
        {[...groups.entries()].map(([label, list]) => {
          const open = list.some((o) => o.closedAt === null);
          return (
            <section key={label} className="rounded-2xl bg-white p-3">
              <header className="flex items-center justify-between">
                <b className="text-lg">{label}</b>
                <span className={`rounded-full px-3 py-1 text-sm font-bold ${open ? 'bg-yellow-100 text-ink' : 'bg-green-100 text-ok'}`}>{open ? 'Abierta' : 'Cobrada ✔'}</span>
              </header>
              {list.map((o) => (
                <div key={o.id} className="mt-1 border-t border-line pt-1 text-sm">
                  <span className="text-mut">
                    {o.code} · {hhmm(o.sentAt)} · {STATUS_LABEL[orderStatus(o)]}
                  </span>
                  <div>{o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</div>
                </div>
              ))}
              <div className="mt-1 text-right font-bold">{money(list.reduce((s, o) => s + o.total, 0))}</div>
              <button type="button" onClick={() => setVerCuenta(label)} className="mt-2 w-full rounded-xl border-2 border-line py-2 font-bold">
                🧾 Mostrar la cuenta
              </button>
            </section>
          );
        })}
      </div>
      {verCuenta && groups.get(verCuenta) && (
        <CuentaSheet
          label={verCuenta}
          orders={groups.get(verCuenta)!}
          paid={groups.get(verCuenta)!.reduce((s, o) => s + (paidByOrder(orders, payments).get(o.id) ?? 0), 0)}
          onClose={() => setVerCuenta(null)}
        />
      )}
    </div>
  );
}

export function MiCaja() {
  const { me, payments, tabs } = useCantina();
  const mine = payments.filter((p) => p.by === me?.id && !p.voidedAt).sort((a, b) => b.at - a.at);
  const total = (m: 'efectivo' | 'transferencia' | 'mp' | 'cuenta') => mine.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0);
  const cobrado = mine.filter((p) => p.method !== 'cuenta').reduce((s, p) => s + p.amount, 0);
  const myOpen = tabs.filter((t) => t.waiters.some((w) => w.id === me?.id));
  const cashOwed = mine.filter((p) => p.aRendir);
  const pendiente = cashOwed.filter((p) => !p.rendidoAt).reduce((s, p) => s + p.amount, 0);

  return (
    <div className="pb-6">
      <div className="rounded-2xl bg-white p-4 text-center">
        <div className="text-sm text-mut">Cobraste hoy</div>
        <div className="text-4xl font-extrabold">{money(cobrado)}</div>
        {pendiente > 0 || !cashOwed.length ? (
          <div className="mt-2 rounded-xl bg-yellow-100 p-2 font-bold">Efectivo para rendir en caja: {money(pendiente)}</div>
        ) : (
          <div className="mt-2 rounded-xl bg-green-100 p-2 font-bold text-ok">✔ Ya rendiste todo</div>
        )}
        <div className="mt-2 text-sm text-mut">
          Transferencia {money(total('transferencia') + total('mp'))} · A cuenta {money(total('cuenta'))}
        </div>
      </div>

      {myOpen.length > 0 && (
        <p className="mt-3 rounded-2xl bg-orange-50 p-3 font-semibold text-warn">
          Te quedan {myOpen.length} {myOpen.length === 1 ? 'mesa abierta' : 'mesas abiertas'} por {money(myOpen.reduce((s, t) => s + t.remaining, 0))}.
        </p>
      )}

      <SectionTitle>Mesas cobradas</SectionTitle>
      {mine.length ? (
        <div className="rounded-2xl bg-white">
          {mine.map((p) => (
            <div key={p.id} className="flex items-center justify-between border-b border-line p-3 last:border-0">
              <span>
                <b>{p.label}</b>
                <span className="block text-sm text-mut">
                  {hhmm(p.at)} · {METHOD_LABEL[p.method]}
                  {p.deudor ? ` · ${p.deudor}` : ''}
                  {p.rendidoAt ? ' · ✓ rendido' : ''}
                </span>
              </span>
              <b>{money(p.amount)}</b>
            </div>
          ))}
        </div>
      ) : (
        <Empty>Todavía no cobraste ninguna mesa.</Empty>
      )}
    </div>
  );
}
