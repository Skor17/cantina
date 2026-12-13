// Reportes: qué se vendió y cuánto se cobró en el día, la semana, el mes o toda la temporada.
// Usa los resúmenes guardados de cada jornada (se guardan al cerrar la caja, o solos al día siguiente)
// y la jornada de hoy en vivo. Sirve para saber qué encargar y cuánto falta para la meta del viaje.
import { useEffect, useMemo, useState } from 'react';
import { formatJornada, jornadasBetween, monthStart, shiftJornada, shortJornada } from '../../domain/jornada';
import { money } from '../../domain/money';
import { aggregate, controlDiff, summarizeDay, type DaySummary, type RangeSummary } from '../../domain/reports';
import { fetchJornada, fetchResumenes, saveResumen } from '../../data/actions';
import type { Resumen } from '../../data/converters';
import { useCantina } from '../../data/store';
import { notify } from '../../lib/notify';
import { plural } from '../../lib/text';
import { readJSON, writeJSON } from '../../lib/storage';
import { usePersisted } from '../../lib/usePersisted';
import { BarList, ColumnChart, Meter } from '../../ui/charts';
import { Btn, Empty, SectionTitle } from '../../ui/kit';
import { Stat } from '../caja/CajaHoy';
import { downloadExcel } from './excel';

type Preset = 'hoy' | 'ayer' | '7d' | 'mes' | 'todo';
const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'ayer', label: 'Ayer' },
  { id: '7d', label: '7 días' },
  { id: 'mes', label: 'Este mes' },
  { id: 'todo', label: 'Temporada' },
];

function rangeFor(p: Preset, today: string): { from: string; to: string; title: string } {
  if (p === 'hoy') return { from: today, to: today, title: `Hoy (${formatJornada(today)})` };
  if (p === 'ayer') {
    const y = shiftJornada(today, -1);
    return { from: y, to: y, title: `Ayer (${formatJornada(y)})` };
  }
  if (p === '7d') return { from: shiftJornada(today, -6), to: today, title: 'Últimos 7 días' };
  if (p === 'mes') return { from: monthStart(today), to: today, title: 'Este mes' };
  return { from: '2025-01-01', to: today, title: 'Toda la temporada' };
}

/**
 * Completa los resúmenes de jornadas pasadas que nadie cerró (una vez por jornada y por celular).
 * Lo corre la caja al abrir la app: así los reportes de semana/temporada leen pocos documentos.
 */
export async function ensureResumenes(cid: string, today: string): Promise<void> {
  const key = `cantina-resumen-hasta-${cid}`;
  const yesterday = shiftJornada(today, -1);
  const checkedUntil = readJSON<string>(key, shiftJornada(today, -15));
  if (checkedUntil >= yesterday) return;
  const from = shiftJornada(checkedUntil, 1);
  const have = new Set((await fetchResumenes(cid, from, yesterday)).map((r) => r.jornada));
  for (const j of jornadasBetween(from, yesterday)) {
    if (have.has(j)) continue;
    const { orders, payments } = await fetchJornada(cid, j);
    if (orders.length) saveResumen(cid, summarizeDay(j, orders, payments));
  }
  writeJSON(key, yesterday);
}

export function Reportes() {
  const { session, cantina, staff, orders, payments, gastos, jornada } = useCantina();
  const nameOf = (id: string, fallback: string) => staff.find((x) => x.id === id)?.name ?? fallback;
  const [preset, setPreset] = usePersisted<Preset>('cantina-reporte', '7d');
  const [saved, setSaved] = useState<Resumen[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const range = rangeFor(preset, jornada);

  useEffect(() => {
    if (range.from === jornada) {
      setSaved([]);
      return;
    }
    let alive = true;
    setLoading(true);
    fetchResumenes(session.cid, range.from, range.to)
      .then((r) => alive && setSaved(r))
      .catch(() => notify('No se pudieron leer los reportes (¿hay señal?).', 'warn'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [session.cid, range.from, range.to, jornada]);

  const practice = cantina?.practice === true;
  const today = useMemo(() => summarizeDay(jornada, orders, payments, gastos, practice), [jornada, orders, payments, gastos, practice]);
  const days: DaySummary[] = useMemo(() => {
    const past = saved.filter((d) => d.jornada !== jornada && d.jornada >= range.from && d.jornada <= range.to);
    // en modo práctica, "Hoy" muestra la práctica; la semana y la temporada, solo lo real
    const withToday = range.to >= jornada && today.pedidos > 0 && (!practice || range.from === jornada);
    return withToday ? [...past, today] : past;
  }, [saved, today, jornada, range.from, range.to, practice]);
  const r = useMemo(() => aggregate(days), [days]);
  const multiDay = range.from !== range.to;
  const activeHours = r.porHora.map((v, h) => ({ h, v })).filter((x) => x.v > 0);

  async function recalc() {
    setBusy(true);
    try {
      const list = jornadasBetween(range.from, shiftJornada(jornada, -1) < range.to ? shiftJornada(jornada, -1) : range.to).slice(-62);
      for (const j of list) {
        const { orders: o, payments: p } = await fetchJornada(session.cid, j);
        if (o.length) saveResumen(session.cid, summarizeDay(j, o, p));
      }
      setSaved(await fetchResumenes(session.cid, range.from, range.to));
      notify('✔ Reportes recalculados', 'ok');
    } catch {
      notify('No se pudo recalcular (¿hay señal?).', 'warn');
    } finally {
      setBusy(false);
    }
  }

  async function excel() {
    setBusy(true);
    try {
      const single = !multiDay && range.from === jornada;
      await downloadExcel({
        cantinaName: cantina?.name ?? 'cantina',
        title: range.title,
        fileTag: (multiDay ? `${range.from}_a_${range.to}` : range.from) + (practice && single ? '_PRACTICA' : ''),
        days,
        ...(single ? { orders, payments, gastos } : {}),
      });
      notify('✔ Excel descargado', 'ok');
    } catch (e) {
      console.error(e);
      notify('No se pudo generar el Excel.', 'warn');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-6">
      <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3" role="tablist" aria-label="Período">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={preset === p.id}
            onClick={() => setPreset(p.id)}
            className={`flex-none rounded-full border-2 px-4 py-2 font-semibold ${preset === p.id ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {practice && (
        <p className="mt-2 rounded-2xl bg-yellow-100 p-2 text-center text-sm font-semibold">
          🧪 Modo práctica: "Hoy" muestra lo de práctica. Los otros períodos muestran solo lo real.
        </p>
      )}

      <div className={loading ? 'opacity-50 transition-opacity' : ''}>
        <div className="mt-3 rounded-2xl bg-white p-4 text-center">
          <div className="text-sm text-mut">{range.title} · cobrado</div>
          <div className="text-4xl font-extrabold break-words tabular-nums sm:text-5xl">{money(r.cobrado)}</div>
          <div className="mt-1 text-sm text-mut">
            Vendido {money(r.vendido)} · {plural(r.cuentas, 'cuenta', 'cuentas')} · promedio {money(r.ticketPromedio)}
            {multiDay ? ` · ${plural(r.dias.length, 'jornada', 'jornadas')}` : ''}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-bg p-2">
              <b className="block text-xl">{money(r.gastos)}</b>
              <span className="text-sm text-mut">gastos</span>
            </div>
            <div className="rounded-xl bg-green-50 p-2">
              <b className="block text-xl text-ok">{money(r.ganancia)}</b>
              <span className="text-sm text-mut">ganancia</span>
            </div>
          </div>
        </div>

        {cantina && cantina.goal > 0 && preset === 'todo' && (
          <div className="mt-2">
            <Meter value={r.ganancia} goal={cantina.goal} label={`Meta del viaje: ${money(r.ganancia)} de ${money(cantina.goal)} (ganancia)`} />
          </div>
        )}

        {!days.length ? (
          <Empty>{loading ? 'Cargando…' : 'No hay ventas en este período.'}</Empty>
        ) : (
          <>
            <div className={`mt-2 grid gap-2 ${r.porMedio.mp ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
              <Stat label="efectivo" value={money(r.porMedio.efectivo)} />
              <Stat label="transferencia" value={money(r.porMedio.transferencia)} />
              {r.porMedio.mp > 0 && <Stat label="Mercado Pago" value={money(r.porMedio.mp)} />}
              <Stat label="anotado a cuenta" value={money(r.porMedio.cuenta)} tone="text-warn" />
            </div>
            <ControlBox r={r} />
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Stat label="mesas" value={money(r.porLugar.mesa)} />
              <Stat label="venta en caja" value={money(r.porLugar.caja)} />
              <Stat label="para retirar" value={money(r.porLugar.retirar)} />
            </div>

            {multiDay && r.dias.length > 1 && (
              <div className="mt-3">
                <ColumnChart
                  title="Cobrado por jornada"
                  format={money}
                  data={r.dias.map((d) => ({ key: d.jornada, label: shortJornada(d.jornada), value: d.cobrado, detail: `${shortJornada(d.jornada)} · ${plural(d.pedidos, 'pedido', 'pedidos')}` }))}
                />
              </div>
            )}

            <SectionTitle>Qué se vendió (unidades)</SectionTitle>
            <BarList
              title={`Productos · ${range.title}`}
              format={(n) => `${n}`}
              rows={r.porProducto.slice(0, 15).map((p) => ({ key: p.pid || p.name, label: p.name, value: p.qty, sub: money(p.total) }))}
            />
            {r.porProducto.length > 15 && (
              <details className="mt-2 rounded-2xl bg-white p-3">
                <summary className="font-semibold">Ver los {r.porProducto.length} productos</summary>
                {r.porProducto.map((p) => (
                  <div key={p.pid || p.name} className="flex justify-between border-b border-line py-1 text-sm last:border-0">
                    <span>
                      <b>{p.qty}×</b> {p.name}
                    </span>
                    <span>{money(p.total)}</span>
                  </div>
                ))}
              </details>
            )}

            {activeHours.length > 1 && (
              <div className="mt-3">
                <ColumnChart
                  title="Vendido por hora"
                  format={money}
                  height={140}
                  data={activeHours.map(({ h, v }) => ({ key: String(h), label: `${h} h`, value: v, detail: `de ${h} a ${(h + 1) % 24} h` }))}
                />
              </div>
            )}

            <SectionTitle>Por persona</SectionTitle>
            <div className="overflow-x-auto rounded-2xl bg-white">
              <table className="w-full text-left text-sm">
                <thead className="text-mut">
                  <tr>
                    <th className="p-2">Persona</th>
                    <th className="p-2 text-right">Pedidos</th>
                    <th className="p-2 text-right">Vendió</th>
                    <th className="p-2 text-right">Cobró</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {r.porPersona.map((p) => (
                    <tr key={p.staffId} className="border-t border-line">
                      <td className="p-2 font-semibold">{nameOf(p.staffId, p.name)}</td>
                      <td className="p-2 text-right">{p.pedidos}</td>
                      <td className="p-2 text-right">{money(p.vendido)}</td>
                      <td className="p-2 text-right">{money(p.efectivo + p.transferencia + p.mp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {multiDay && (
              <>
                <SectionTitle>Por jornada</SectionTitle>
                <div className="rounded-2xl bg-white">
                  {[...r.dias].reverse().map((d) => (
                    <div key={d.jornada} className="flex justify-between border-b border-line p-2 text-sm tabular-nums last:border-0">
                      <span>{shortJornada(d.jornada)}</span>
                      <span>
                        {plural(d.pedidos, 'pedido', 'pedidos')} · <b>{money(d.cobrado)}</b>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <Btn variant="ok" onClick={() => void excel()} disabled={busy || !days.length}>
            📥 Excel
          </Btn>
          <Btn variant="ghost" onClick={() => void recalc()} disabled={busy || range.from === jornada}>
            ↻ Recalcular
          </Btn>
        </div>
      </div>
    </div>
  );
}

/** Control para administración: lo vendido (ítems) tiene que coincidir con la plata que entró por la caja. */
function ControlBox({ r }: { r: Pick<RangeSummary, 'vendido' | 'cobrado' | 'cobrosDeuda' | 'otrosDias' | 'porMedio' | 'porCobrar' | 'extras'> }) {
  const diff = controlDiff(r);
  const rows: Array<[string, number]> = [
    ['Cobrado (efectivo + transferencias)', r.cobrado],
    ['− lo que se cobró de deudas viejas', -r.cobrosDeuda],
    ['+ anotado a cuenta', r.porMedio.cuenta],
    ...(r.otrosDias > 0 ? ([['− de encargues de otros días', -r.otrosDias]] as Array<[string, number]>) : []),
    ['+ sin cobrar todavía', r.porCobrar],
  ];
  return (
    <div className={`mt-2 rounded-2xl p-3 ${diff === 0 ? 'bg-green-50' : 'bg-orange-50'}`}>
      <b className={diff === 0 ? 'text-ok' : 'text-warn'}>
        {diff === 0 ? '✔ Control: lo vendido coincide con lo que entró a la caja' : `⚠ Control: hay ${money(Math.abs(diff))} de diferencia`}
      </b>
      <div className="mt-2 grid gap-0.5 text-sm tabular-nums">
        <div className="flex justify-between font-semibold">
          <span>Vendido (productos{r.extras ? ', pileta y otros' : ''})</span>
          <span>{money(r.vendido)}</span>
        </div>
        {rows.map(([label, v]) => (
          <div key={label} className="flex justify-between text-mut">
            <span>{label}</span>
            <span>{money(v)}</span>
          </div>
        ))}
      </div>
      {diff !== 0 && <p className="mt-1 text-sm">{diff > 0 ? 'Se vendió más de lo que entró: puede faltar un cobro.' : 'Entró más de lo vendido: puede haber un cobro de más o repetido.'}</p>}
    </div>
  );
}
