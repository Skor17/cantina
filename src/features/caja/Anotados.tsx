// Anotados: lo que quedó "a cuenta" (fiado), de todas las jornadas. Cada deuda tiene nombre y teléfono; se cobra
// todo junto o en partes, en efectivo o por transferencia, y la plata cuenta en la caja del día en que se cobra.
// Cuando lo cobrado llega al total, la deuda pasa a "canceladas".
import { useMemo, useState } from 'react';
import { norm } from '../../domain/categories';
import { formatJornada } from '../../domain/jornada';
import { money } from '../../domain/money';
import { MONEY_METHODS, debtorsFrom, type Debt } from '../../domain/payments';
import { normalizeWhatsapp } from '../../domain/pedidoLink';
import { collectDebt, type PaymentPart } from '../../data/actions';
import { useCantina } from '../../data/store';
import { notify } from '../../lib/notify';
import { plural } from '../../lib/text';
import { Btn, Empty, SectionTitle, Sheet, inputClass } from '../../ui/kit';
import { PayPanel } from '../shared/PayPanel';

type Debtor = ReturnType<typeof debtorsFrom>[number];

export function Anotados() {
  const { debts, cantina } = useCantina();
  const [q, setQ] = useState('');
  const [cobrando, setCobrando] = useState<Debtor | null>(null);
  const open = useMemo(() => debtorsFrom(debts.filter((d) => d.saldo > 0)), [debts]);
  const closed = useMemo(() => debts.filter((d) => d.saldo === 0).sort((a, b) => b.origin.at - a.origin.at), [debts]);
  const visible = q.trim() ? open.filter((d) => norm(`${d.nombre} ${d.tel}`).includes(norm(q.trim()))) : open;
  const total = open.reduce((s, d) => s + d.saldo, 0);

  return (
    <div className="pb-6">
      <div className="rounded-2xl bg-white p-4 text-center">
        <div className="text-sm text-mut">Total anotado a cuenta (sin cobrar)</div>
        <div className="text-4xl font-extrabold text-warn">{money(total)}</div>
        <div className="mt-1 text-sm text-mut">{plural(open.length, 'persona debe', 'personas deben')}</div>
      </div>
      <p className="mt-2 text-sm text-mut">
        Para anotar: al cobrar una mesa o una venta elegí <b>📒 A cuenta</b> y cargá nombre y teléfono. Cuando la persona paga, tocá <b>Cobrar</b> acá.
      </p>
      {open.length > 3 && (
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Buscar por nombre o teléfono" aria-label="Buscar deudor" className={inputClass + ' mt-2'} />
      )}

      <SectionTitle>Deben</SectionTitle>
      {!visible.length && <Empty>{q ? 'Nadie coincide con la búsqueda.' : 'No hay nada anotado. ¡Todo cobrado!'}</Empty>}
      <div className="grid gap-2">
        {visible.map((d) => (
          <section key={d.key} className="rounded-2xl bg-white p-3">
            <header className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <b className="block truncate text-lg">{d.nombre}</b>
                <span className="text-sm text-mut">{d.tel}</span>
              </div>
              <b className="flex-none text-xl text-warn tabular-nums sm:text-2xl">{money(d.saldo)}</b>
            </header>
            <ul className="mt-1 text-sm">
              {d.debts.map((x) => (
                <li key={x.origin.id} className="flex justify-between border-t border-line py-1">
                  <span>
                    {formatJornada(x.origin.jornada)} · {x.origin.label} · anotó {x.origin.byName}
                    {x.pagado > 0 && <span className="text-mut"> · pagó {money(x.pagado)} de {money(x.origin.amount)}</span>}
                  </span>
                  <b>{money(x.saldo)}</b>
                </li>
              ))}
            </ul>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <a href={`tel:${d.tel.replace(/[^\d+]/g, '')}`} className="flex min-h-12 items-center justify-center rounded-2xl border-2 border-line font-bold">
                📞 Llamar
              </a>
              <a
                href={`https://wa.me/${normalizeWhatsapp(d.tel)}?text=${encodeURIComponent(`¡Hola ${d.nombre}! Te escribimos de ${cantina?.name ?? 'la cantina'}: te quedó anotado ${money(d.saldo)}. Cuando puedas, pasá por la caja o transferinos${cantina?.alias ? ` al alias ${cantina.alias}` : ''}. ¡Gracias!`)}`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-12 items-center justify-center rounded-2xl border-2 border-line font-bold"
              >
                💬 Avisar
              </a>
              <Btn onClick={() => setCobrando(d)}>Cobrar</Btn>
            </div>
          </section>
        ))}
      </div>

      {closed.length > 0 && (
        <details className="mt-5 rounded-2xl bg-white p-3">
          <summary className="font-semibold">Canceladas ({closed.length})</summary>
          {closed.slice(0, 50).map((x) => (
            <div key={x.origin.id} className="flex justify-between border-b border-line py-1 text-sm last:border-0">
              <span>
                {x.origin.deudor} · {formatJornada(x.origin.jornada)} · {x.origin.label}
              </span>
              <span className="text-ok">{money(x.origin.amount)} ✔</span>
            </div>
          ))}
        </details>
      )}

      {cobrando && <CobrarSheet debtor={cobrando} onClose={() => setCobrando(null)} />}
    </div>
  );
}

/** Cobrar a una persona: todo lo que debe o una parte. Se descuenta de sus deudas más viejas primero. */
function CobrarSheet({ debtor, onClose }: { debtor: Debtor; onClose: () => void }) {
  const { session, me, jornada, cantina } = useCantina();
  const [text, setText] = useState(String(debtor.saldo));
  const amount = Math.min(debtor.saldo, Number(text) || 0);

  function pay(parts: PaymentPart[]) {
    if (!me) return;
    // cada parte (efectivo, transferencia) se reparte entre sus deudas, de la más vieja a la más nueva
    const left = new Map<string, number>(debtor.debts.map((d) => [d.origin.id, d.saldo]));
    for (const part of parts) {
      let rest = part.amount;
      for (const d of debtor.debts as Debt[]) {
        const owed = left.get(d.origin.id) ?? 0;
        if (rest <= 0 || owed <= 0) continue;
        const take = Math.min(rest, owed);
        collectDebt(session.cid, { debt: d, amount: take, method: part.method, jornada, by: me, practice: cantina?.practice === true });
        left.set(d.origin.id, owed - take);
        rest -= take;
      }
    }
    const resto = debtor.saldo - amount;
    notify(`✔ Cobrado ${money(amount)} a ${debtor.nombre}${resto > 0 ? ` · le quedan ${money(resto)}` : ' · deuda cancelada'}`, 'ok');
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={`Cobrar a ${debtor.nombre}`}>
      <p className="mb-2 text-mut">Debe {money(debtor.saldo)}. Si paga una parte, cambiá el monto.</p>
      <input inputMode="numeric" className={inputClass} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 8))} aria-label="Monto que paga" />
      <div className="mt-3">
        {amount > 0 && <PayPanel key={amount} amount={amount} methods={MONEY_METHODS} confirmLabel={`Cobrar ${money(amount)}`} onConfirm={pay} />}
      </div>
    </Sheet>
  );
}
