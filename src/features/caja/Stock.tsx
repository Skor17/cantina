// Stock del día y faltantes. La caja carga cuánto hay hoy de cada producto controlado; la app descuenta
// lo vendido, avisa cuando quedan pocos y lo marca agotado al llegar a cero.
import { useState } from 'react';
import { productComparator } from '../../domain/categories';
import { hhmm } from '../../domain/jornada';
import { leftover, soldByProduct, stockLines } from '../../domain/stock';
import { fetchJornada, fetchLastStock, resolveFaltante, setStock } from '../../data/actions';
import { useCantina } from '../../data/store';
import { notify } from '../../lib/notify';
import { Btn, Empty, SectionTitle } from '../../ui/kit';
import { FaltanteSheet } from '../shared/Faltante';

export function Stock() {
  const { session, me, products, stockDay, orders, faltantes, jornada, cantina } = useCantina();
  const [faltaOpen, setFaltaOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const cmp = productComparator(cantina?.catOrder);
  const lines = stockLines(products, stockDay, orders).sort((a, b) => cmp(a.product, b.product));

  function setAvailable(pid: string, value: string) {
    const n = Number(value.replace(/\D/g, ''));
    if (value.trim() === '' || !Number.isFinite(n)) return;
    setStock(session.cid, jornada, { [pid]: n });
  }

  async function fromLastDay() {
    setBusy(true);
    try {
      const last = await fetchLastStock(session.cid, jornada);
      if (!last) return notify('No hay stock cargado de jornadas anteriores.', 'warn');
      const day = await fetchJornada(session.cid, last.jornada);
      const left = leftover(last, soldByProduct(day.orders));
      const tracked = new Set(lines.map((l) => l.product.id));
      const items = Object.fromEntries(Object.entries(left).filter(([pid]) => tracked.has(pid)));
      setStock(session.cid, jornada, items);
      notify(`✔ Cargado lo que quedó el ${last.jornada.split('-').reverse().slice(0, 2).join('/')}. Sumá lo que se compró.`, 'ok');
    } catch {
      notify('No se pudo leer la jornada anterior (¿hay señal?).', 'warn');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-6">
      <SectionTitle>Faltantes ({faltantes.length})</SectionTitle>
      {faltantes.length ? (
        <div className="rounded-2xl bg-white">
          {[...faltantes]
            .sort((a, b) => a.at - b.at)
            .map((f) => (
              <div key={f.id} className="flex items-center gap-2 border-b border-line p-3 last:border-0">
                <span className="flex-1">
                  <b>{f.text}</b>
                  <span className="block text-sm text-mut">
                    {f.byName} · {hhmm(f.at)}
                  </span>
                </span>
                {me && (
                  <Btn variant="ok" onClick={() => resolveFaltante(session.cid, f.id, me.id)}>
                    Resuelto
                  </Btn>
                )}
              </div>
            ))}
        </div>
      ) : (
        <Empty>Nadie avisó que falte nada.</Empty>
      )}
      <Btn variant="ghost" className="mt-2 w-full" onClick={() => setFaltaOpen(true)}>
        📝 Avisar faltante
      </Btn>

      <SectionTitle>Stock de hoy</SectionTitle>
      {!lines.length ? (
        <Empty>Ningún producto tiene "controlar stock". Se activa por producto en Más › Menú (por ejemplo, panes de hamburguesa).</Empty>
      ) : (
        <>
          <p className="mb-2 text-sm text-mut">Cargá cuánto hay hoy. Lo vendido se descuenta solo y, al llegar a cero, se marca agotado.</p>
          <Btn variant="ghost" className="mb-2 w-full" disabled={busy} onClick={() => void fromLastDay()}>
            ↺ Empezar con lo que quedó la última jornada
          </Btn>
          <div className="rounded-2xl bg-white">
            {lines.map((l) => (
              <div key={l.product.id} className="flex items-center gap-2 border-b border-line p-3 last:border-0">
                <span className="flex-1">
                  <b className={l.out ? 'text-bad' : ''}>{l.product.name}</b>
                  <span className="block text-sm text-mut">
                    vendidos {l.sold}
                    {l.remaining !== null && (
                      <>
                        {' · '}
                        <b className={l.out ? 'text-bad' : l.low ? 'text-warn' : 'text-ok'}>
                          {l.out ? 'AGOTADO' : `quedan ${l.remaining}`}
                        </b>
                      </>
                    )}
                  </span>
                </span>
                <label className="flex items-center gap-1 text-sm text-mut">
                  hay
                  <input
                    key={`${l.product.id}-${l.available}`}
                    inputMode="numeric"
                    defaultValue={l.available ?? ''}
                    placeholder="—"
                    aria-label={`Cuánto hay de ${l.product.name}`}
                    onBlur={(e) => setAvailable(l.product.id, e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    className="w-20 rounded-xl border-2 border-line px-2 py-2 text-center text-lg font-bold text-ink"
                  />
                </label>
              </div>
            ))}
          </div>
        </>
      )}
      <FaltanteSheet open={faltaOpen} onClose={() => setFaltaOpen(false)} />
    </div>
  );
}
