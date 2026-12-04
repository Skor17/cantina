// "Mi caja": lo que cobró cada uno en la jornada (mesa por mesa) y cuánto efectivo tiene que rendir.
import { hhmm } from '../../domain/jornada';
import { money } from '../../domain/money';
import { METHOD_LABEL } from '../../domain/payments';
import { useCantina } from '../../data/store';
import { Empty, SectionTitle } from '../../ui/kit';

export function MiCaja() {
  const { me, payments, tabs } = useCantina();
  const mine = payments.filter((p) => p.by === me?.id && !p.voidedAt).sort((a, b) => b.at - a.at);
  const total = (m: 'efectivo' | 'transferencia' | 'mp') => mine.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0);
  const cobrado = mine.reduce((s, p) => s + p.amount, 0);
  const myOpen = tabs.filter((t) => t.waiters.some((w) => w.id === me?.id));

  return (
    <div className="pb-6">
      <div className="rounded-2xl bg-white p-4 text-center">
        <div className="text-sm text-mut">Cobraste hoy</div>
        <div className="text-4xl font-extrabold">{money(cobrado)}</div>
        <div className="mt-2 rounded-xl bg-yellow-100 p-2 font-bold">Efectivo para rendir en caja: {money(total('efectivo'))}</div>
        <div className="mt-2 text-sm text-mut">
          Transferencia {money(total('transferencia'))} · Mercado Pago {money(total('mp'))}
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
