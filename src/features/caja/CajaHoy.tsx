// La caja del día, en vivo: cuánto se cobró, gastos y ganancia, mesas sin cobrar, cuánto tiene que rendir
// cada uno, qué se vendió (para saber qué encargar), transferencias por verificar y el cierre de caja.
import { useMemo, useState } from 'react';
import { formatJornada, hhmm } from '../../domain/jornada';
import { money, parseMoney } from '../../domain/money';
import { METHOD_ICON, METHOD_LABEL, MONEY_METHODS } from '../../domain/payments';
import { cashByPerson, controlDiff, pendingCash, summarizeDay, unverifiedPayments, type CashByPerson } from '../../domain/reports';
import type { PayMethod, Payment } from '../../domain/types';
import { addGasto, changePaymentMethod, markRendido, saveResumen, verifyPayment, voidGasto, voidPayment } from '../../data/actions';
import { useCantina } from '../../data/store';
import { now } from '../../lib/clock';
import { notify } from '../../lib/notify';
import { plural } from '../../lib/text';
import { Btn, Empty, Field, SectionTitle, Sheet, inputClass } from '../../ui/kit';
import { downloadExcel } from '../admin/excel';
import { askConfirm } from '../../lib/ask';
import { TableView } from '../mesas/TableView';

export function Stat({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-white px-1.5 py-3 text-center">
      {/* el tamaño se achica en pantallas angostas para que montos grandes no se salgan de la caja */}
      <b className={`block text-[clamp(0.95rem,4.6vw,1.5rem)] leading-tight tabular-nums break-words ${tone}`}>{value}</b>
      <span className="block text-xs leading-tight text-mut sm:text-sm">{label}</span>
    </div>
  );
}

export function CajaHoy() {
  const { session, me, cantina, staff, orders, payments, gastos, tabs, jornada, debts } = useCantina();
  const nameOf = (id: string, fallback: string) => staff.find((x) => x.id === id)?.name ?? fallback;
  const practice = cantina?.practice === true;
  const s = useMemo(() => summarizeDay(jornada, orders, payments, gastos, practice), [jornada, orders, payments, gastos, practice]);
  const pendientes = unverifiedPayments(payments, practice);
  const efectivoMozos = useMemo(() => cashByPerson(pendingCash(payments, practice)), [payments, practice]);
  const faltaRendir = new Map(efectivoMozos.map((g) => [g.staffId, g.total]));
  const [closing, setClosing] = useState(false);
  const [addingGasto, setAddingGasto] = useState(false);
  const [fixing, setFixing] = useState<Payment | null>(null);
  const [openTab, setOpenTab] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const diff = controlDiff(s);

  async function recibi(g: CashByPerson) {
    if (!me) return;
    const name = nameOf(g.staffId, g.name);
    if (await askConfirm(`¿${name} te dio ${money(g.total)} en efectivo?`, { ok: 'Sí, lo recibí' })) {
      markRendido(session.cid, g.payments.map((p) => p.id), me.id);
      notify(`✔ Recibiste ${money(g.total)} de ${name}`, 'ok');
    }
  }

  async function excel() {
    setBusy(true);
    try {
      await downloadExcel({ cantinaName: cantina?.name ?? 'cantina', title: `Jornada ${formatJornada(jornada)}`, fileTag: practice ? `${jornada}_PRACTICA` : jornada, days: [s], orders, payments, gastos });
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
      <div className="rounded-2xl bg-white p-4 text-center">
        <div className="text-sm text-mut">Cobrado hoy · {formatJornada(jornada)}</div>
        <div className="text-4xl font-extrabold text-ok">{money(s.cobrado)}</div>
        <div className="mt-1 text-sm text-mut">
          {plural(s.cuentas, 'cuenta', 'cuentas')} · promedio {money(s.ticketPromedio)}
          {s.cobrosDeuda > 0 && <> · {money(s.cobrosDeuda)} de deudas</>}
          {s.extras > 0 && <> · {money(s.extras)} pileta y otros</>}
          {s.gastos > 0 && (
            <>
              {' · '}gastos {money(s.gastos)} · <b className="text-ink">ganancia {money(s.ganancia)}</b>
            </>
          )}
        </div>
      </div>

      <div className={`mt-2 grid gap-2 ${s.porMedio.mp ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
        <Stat label="efectivo" value={money(s.porMedio.efectivo)} />
        <Stat label="transferencia" value={money(s.porMedio.transferencia)} />
        {s.porMedio.mp > 0 && <Stat label="Mercado Pago" value={money(s.porMedio.mp)} />}
        <Stat label="a cuenta (anotado)" value={money(s.porMedio.cuenta)} tone="text-warn" />
      </div>

      <div className={`mt-2 rounded-2xl p-3 text-sm ${diff === 0 ? 'bg-green-50' : 'bg-orange-50'}`}>
        <b className={diff === 0 ? 'text-ok' : 'text-warn'}>{diff === 0 ? '✔ Control: lo vendido coincide con la plata' : `⚠ Control: no coincide por ${money(Math.abs(diff))}`}</b>
        <p className="mt-1 text-mut">
          Vendido {money(s.vendido)} = cobrado {money(s.cobrado - s.cobrosDeuda)} + anotado a cuenta {money(s.porMedio.cuenta)}
          {s.otrosDias > 0 && <> − {money(s.otrosDias)} de encargues de otros días</>} + sin cobrar {money(s.porCobrar)}
          {diff !== 0 && <> · Puede ser un cobro de más o de menos: revisá las mesas y los cobros de abajo.</>}
        </p>
      </div>

      {efectivoMozos.length > 0 && (
        <>
          <SectionTitle>💵 Efectivo que tienen los mozos ({efectivoMozos.length})</SectionTitle>
          <p className="mb-2 text-sm text-mut">Cuando cada uno te da la plata, contala y tocá Recibí. Si le diste cambio para el vuelto, que te lo devuelva aparte.</p>
          <div className="grid gap-2">
            {efectivoMozos.map((g) => (
              <div key={g.staffId} className="rounded-2xl bg-white p-3">
                <b className="text-lg">{nameOf(g.staffId, g.name)}</b>
                <div className="mt-1">
                  {g.payments.map((p) => (
                    <div key={p.id} className="flex justify-between border-b border-line py-1 text-sm last:border-0">
                      <span>
                        {hhmm(p.at)} · {p.label}
                      </span>
                      <span className="tabular-nums">{money(p.amount)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 text-right text-3xl font-extrabold tabular-nums">{money(g.total)}</div>
                {me && (
                  <Btn variant="ok" big className="mt-2 w-full" onClick={() => void recibi(g)}>
                    Recibí {money(g.total)} ✓
                  </Btn>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {pendientes.length > 0 && (
        <>
          <SectionTitle>Transferencias y MP por verificar ({pendientes.length})</SectionTitle>
          <p className="mb-2 text-sm text-mut">Fijate en la app del banco o de Mercado Pago que hayan llegado y tocá "Llegó".</p>
          <div className="rounded-2xl bg-white">
            {pendientes.map((p) => (
              <div key={p.id} className="flex items-center gap-2 border-b border-line p-2 last:border-0">
                <span className="flex-1 text-sm">
                  {hhmm(p.at)} · <b>{p.label}</b> · {METHOD_LABEL[p.method]} · {p.byName}
                </span>
                <b>{money(p.amount)}</b>
                {me && (
                  <Btn variant="ok" onClick={() => verifyPayment(session.cid, p.id, me.id)}>
                    Llegó ✓
                  </Btn>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <SectionTitle>Mesas y pedidos sin cobrar ({tabs.length})</SectionTitle>
      {tabs.length ? (
        <div className="rounded-2xl bg-white">
          {tabs.map((t) => (
            <button key={t.key} type="button" onClick={() => setOpenTab(t.key)} className="flex w-full items-center justify-between gap-2 border-b border-line p-3 text-left last:border-0">
              <span>
                <b>{t.label}</b> {t.billAt ? <span className="rounded-full bg-orange-100 px-2 text-xs font-bold text-warn">🧾 pidió la cuenta</span> : null}{' '}
                <span className="text-sm text-mut">· {t.waiters.map((w) => w.name).join(', ')}</span>
              </span>
              <span className="flex-none text-right">
                <b className="block text-brand">{money(t.remaining)}</b>
                <span className="text-xs font-bold text-blue">Cobrar ›</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <Empty>No hay nada sin cobrar.</Empty>
      )}

      <SectionTitle>Gastos de hoy</SectionTitle>
      <div className="rounded-2xl bg-white">
        {gastos.map((g) => (
          <div key={g.id} className={`flex items-center gap-2 border-b border-line p-2 last:border-0 ${g.voidedAt ? 'opacity-50' : ''}`}>
            <span className="flex-1 text-sm">
              {hhmm(g.at)} · <b>{g.concepto}</b> · {g.deCaja ? 'con plata de la caja' : 'lo pagó otro'} · {g.byName}
              {g.voidedAt ? ' · ANULADO' : ''}
            </span>
            <b className={g.voidedAt ? 'line-through' : ''}>{money(g.monto)}</b>
            {!g.voidedAt && me && (
              <button type="button" className="rounded-lg px-2 py-1 text-sm text-bad" onClick={async () => (await askConfirm(`¿Anular el gasto "${g.concepto}"?`, { ok: 'Anular', danger: true })) && voidGasto(session.cid, g.id, me.id)}>
                Anular
              </button>
            )}
          </div>
        ))}
        {!gastos.length && <p className="p-3 text-sm text-mut">Hielo, pan, gas… lo que se compre se anota acá para saber la ganancia real.</p>}
      </div>
      <Btn variant="ghost" className="mt-2 w-full" onClick={() => setAddingGasto(true)}>
        + Anotar un gasto
      </Btn>

      <SectionTitle>Rendición por persona</SectionTitle>
      {s.porPersona.length ? (
        <div className="overflow-x-auto rounded-2xl bg-white">
          <table className="w-full text-left text-sm">
            <thead className="text-mut">
              <tr>
                <th className="p-2">Persona</th>
                <th className="p-2 text-right">Efectivo a rendir</th>
                <th className="p-2 text-right">Falta rendir</th>
                <th className="p-2 text-right">Transf.</th>
                <th className="p-2 text-right">A cuenta</th>
                <th className="p-2 text-right">Vendió</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {s.porPersona.map((p) => (
                <tr key={p.staffId} className="border-t border-line">
                  <td className="p-2 font-semibold">{nameOf(p.staffId, p.name)}</td>
                  <td className="p-2 text-right font-bold">{money(p.efectivo)}</td>
                  <td className={`p-2 text-right ${faltaRendir.get(p.staffId) ? 'font-bold text-warn' : 'text-mut'}`}>{money(faltaRendir.get(p.staffId) ?? 0)}</td>
                  <td className="p-2 text-right">{money(p.transferencia + p.mp)}</td>
                  <td className="p-2 text-right">{money(p.cuenta)}</td>
                  <td className="p-2 text-right text-mut">{money(p.vendido)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Todavía no hay ventas.</Empty>
      )}

      <SectionTitle>Qué se vendió</SectionTitle>
      <div className="mb-2 grid grid-cols-3 gap-2">
        <Stat label="mesas" value={money(s.porLugar.mesa)} />
        <Stat label="venta en caja" value={money(s.porLugar.caja)} />
        <Stat label="para retirar" value={money(s.porLugar.retirar)} />
      </div>
      {s.porProducto.length ? (
        <div className="rounded-2xl bg-white">
          {s.porProducto.map((p) => (
            <div key={p.pid || p.name} className="flex justify-between border-b border-line p-2 last:border-0">
              <span>
                <b>{p.qty}×</b> {p.name}
              </span>
              <span>{money(p.total)}</span>
            </div>
          ))}
        </div>
      ) : (
        <Empty>—</Empty>
      )}

      <SectionTitle>Cobros</SectionTitle>
      {payments.length ? (
        <div className="rounded-2xl bg-white">
          {[...payments]
            .sort((a, b) => b.at - a.at)
            .map((p) => (
              <div key={p.id} className={`flex items-center gap-2 border-b border-line p-2 last:border-0 ${p.voidedAt ? 'opacity-50' : ''}`}>
                <span className="flex-1 text-sm">
                  {hhmm(p.at)} · <b>{p.label}</b> · {METHOD_LABEL[p.method]}
                  {p.method === 'cuenta' && p.deudor ? ` de ${p.deudor}` : ''} · {p.byName}
                  {p.verifiedAt ? ' · ✓ llegó' : ''}
                  {p.aRendir && !p.voidedAt ? (p.rendidoAt ? ' · ✓ rendido' : ' · falta rendir') : ''}
                  {p.voidedAt ? ' · ANULADO' : ''}
                </span>
                <b className={p.voidedAt ? 'line-through' : ''}>{money(p.amount)}</b>
                {!p.voidedAt && me && (
                  <button type="button" className="rounded-lg px-2 py-1 text-sm font-semibold text-blue" onClick={() => setFixing(p)}>
                    Corregir
                  </button>
                )}
              </div>
            ))}
        </div>
      ) : (
        <Empty>Sin cobros.</Empty>
      )}

      <div className="mt-5 grid gap-2">
        <Btn big onClick={() => setClosing(true)}>
          🔒 Cerrar la caja del día
        </Btn>
        <Btn variant="ok" onClick={() => void excel()} disabled={busy || !orders.length}>
          📥 Excel de hoy
        </Btn>
      </div>
      {closing && <CierreSheet onClose={() => setClosing(false)} />}
      {addingGasto && <GastoSheet onClose={() => setAddingGasto(false)} />}
      {fixing && <CorregirSheet payment={fixing} hasCobros={debts.some((d) => d.origin.id === fixing.id && d.cobros.length > 0)} onClose={() => setFixing(null)} />}
      {openTab && <TableView tabKey={openTab} onClose={() => setOpenTab(null)} />}
    </div>
  );
}

/** Con qué se puede corregir un cobro: lo que es plata (no "a cuenta"), y si ya se rindió, no. */
export function canChangeMethod(p: Payment): boolean {
  return !p.voidedAt && p.method !== 'cuenta' && !(p.aRendir && p.rendidoAt);
}

/**
 * Corregir un cobro: si se cargó con el medio equivocado, se cambia en un paso (se anula y queda uno nuevo con
 * el medio correcto, así la venta nunca queda sin cobrar). Si se devolvió la plata o se cobró de más, se anula.
 */
function CorregirSheet({ payment: p, hasCobros, onClose }: { payment: Payment; hasCobros: boolean; onClose: () => void }) {
  const { session, me } = useCantina();
  if (!me) return null;
  const otros = canChangeMethod(p) ? MONEY_METHODS.filter((m) => m !== p.method) : [];

  function cambiar(m: PayMethod) {
    if (!me) return;
    changePaymentMethod(session.cid, p, m, me);
    notify(`✔ Corregido: ${p.label} ${money(p.amount)} ahora es ${METHOD_LABEL[m].toLowerCase()}`, 'ok');
    onClose();
  }

  async function anular() {
    if (!me) return;
    if (p.method === 'cuenta' && hasCobros) return notify('Esta cuenta ya tiene pagos. Primero anulá esos pagos (dicen "Deuda · …").', 'warn');
    const what = p.method === 'cuenta' ? `lo anotado a cuenta de ${p.deudor ?? p.label}` : `el cobro de ${money(p.amount)} (${p.label})`;
    const vuelve = p.method !== 'cuenta' && !p.deuda && p.orderIds.length > 0 ? ' Lo que se había cobrado vuelve a quedar sin cobrar (en "Mesas y pedidos sin cobrar").' : '';
    if (!(await askConfirm(`¿Anular ${what}?${vuelve}`, { ok: 'Anular', danger: true }))) return;
    voidPayment(session.cid, p.id, me.id);
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Corregir el cobro">
      <div className="mb-3 rounded-2xl bg-white p-3">
        <div className="flex justify-between gap-2">
          <b>{p.label}</b>
          <b className="tabular-nums">{money(p.amount)}</b>
        </div>
        <div className="text-sm text-mut">
          {hhmm(p.at)} · {METHOD_ICON[p.method]} {METHOD_LABEL[p.method]}
          {p.method === 'cuenta' && p.deudor ? ` de ${p.deudor}` : ''} · {p.method === 'cuenta' ? 'lo anotó' : 'lo cobró'} {p.byName}
        </div>
      </div>
      {otros.length > 0 && (
        <>
          <p className="mb-2 font-bold">¿Pagó con otro medio?</p>
          <div className="grid gap-2">
            {otros.map((m) => (
              <Btn key={m} big variant="blue" onClick={() => cambiar(m)}>
                {METHOD_ICON[m]} Fue {m === 'efectivo' ? 'en efectivo' : 'por transferencia'}
              </Btn>
            ))}
          </div>
          <p className="mt-2 text-sm text-mut">
            Se cambia solo el medio de pago: mismo monto y mismo día. Queda registrado que lo corregiste vos.
            {p.by !== me.id && otros.includes('efectivo') && <> Si era efectivo y lo cobró {p.byName}, pedile esa plata.</>}
          </p>
          <hr className="my-4 border-line" />
        </>
      )}
      {p.aRendir && p.rendidoAt && p.method !== 'cuenta' && <p className="mb-2 text-sm text-mut">Este efectivo ya te lo rindieron: no se puede cambiar el medio, solo anular.</p>}
      <p className="mb-2 text-sm text-mut">
        {p.method === 'cuenta' ? '¿Se anotó por error?' : '¿Se devolvió la plata o se cobró de más?'}
      </p>
      <Btn variant="gray" className="w-full" onClick={() => void anular()}>
        {p.method === 'cuenta' ? 'Anular lo anotado' : 'Anular el cobro'}
      </Btn>
    </Sheet>
  );
}

function GastoSheet({ onClose }: { onClose: () => void }) {
  const { session, me, cantina, jornada } = useCantina();
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [deCaja, setDeCaja] = useState(true);
  const n = parseMoney(monto);

  function save() {
    if (!me || !concepto.trim() || !n) return notify('Completá qué se compró y cuánto salió.', 'warn');
    addGasto(session.cid, { jornada, concepto, monto: n, deCaja, by: me, practice: cantina?.practice });
    notify(`✔ Gasto anotado: ${concepto.trim()} ${money(n)}`, 'ok');
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Anotar un gasto">
      <div className="grid gap-3">
        <Field label="¿Qué se compró?">
          <input className={inputClass} value={concepto} maxLength={60} onChange={(e) => setConcepto(e.target.value)} placeholder="ej: 2 bolsas de hielo" autoFocus />
        </Field>
        <div className="flex flex-wrap gap-2">
          {['Hielo', 'Pan', 'Gaseosas', 'Gas', 'Carbón', 'Descartables'].map((q) => (
            <button key={q} type="button" onClick={() => setConcepto(q)} className="rounded-full border-2 border-line bg-white px-3 py-2 text-sm font-semibold">
              {q}
            </button>
          ))}
        </div>
        <Field label="¿Cuánto salió?">
          <input className={inputClass} inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value.replace(/[^\d]/g, '').slice(0, 8))} placeholder="$0" />
        </Field>
        <label className="flex items-center gap-3 rounded-2xl bg-white p-3">
          <input type="checkbox" checked={deCaja} onChange={(e) => setDeCaja(e.target.checked)} className="h-6 w-6" />
          <span>
            <b>Se pagó con plata de la caja</b>
            <span className="block text-sm text-mut">Así al cerrar se descuenta del efectivo que tiene que haber.</span>
          </span>
        </label>
        <Btn big onClick={save} disabled={!concepto.trim() || !n}>
          Guardar gasto
        </Btn>
      </div>
    </Sheet>
  );
}

function CierreSheet({ onClose }: { onClose: () => void }) {
  const { session, me, cantina, orders, payments, gastos, tabs, jornada } = useCantina();
  const practice = cantina?.practice === true;
  const s = summarizeDay(jornada, orders, payments, gastos, practice);
  const pendientes = unverifiedPayments(payments, practice);
  const [fondo, setFondo] = useState('');
  const [contado, setContado] = useState('');
  const enMozos = pendingCash(payments, practice);
  const enMozosTotal = enMozos.reduce((x, p) => x + p.amount, 0);
  const esperado = (parseMoney(fondo) ?? 0) + s.porMedio.efectivo - enMozosTotal - s.gastosCaja;
  const counted = parseMoney(contado);
  const diff = counted === null ? null : counted - esperado;

  function save() {
    if (!me || counted === null) return;
    if (practice) {
      notify('🧪 Así se cierra la caja. Como es práctica, no se guardó nada.', 'ok');
      return onClose();
    }
    saveResumen(session.cid, s, { fondo: parseMoney(fondo) ?? 0, contado: counted, esperado, by: me.id, byName: me.name, at: now() });
    notify(`✔ Caja cerrada: ${money(s.cobrado)} cobrados${diff ? ` · ${diff > 0 ? 'sobran' : 'faltan'} ${money(Math.abs(diff))}` : ' · cierra justo'}`, 'ok');
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Cerrar la caja">
      {tabs.length > 0 && (
        <p className="mb-3 rounded-2xl bg-orange-50 p-3 font-semibold text-warn">
          ⚠ {tabs.length === 1 ? 'Queda 1 mesa o pedido' : `Quedan ${tabs.length} mesas o pedidos`} sin cobrar por {money(tabs.reduce((x, t) => x + t.remaining, 0))}. Conviene cobrarlos antes de cerrar.
        </p>
      )}
      {pendientes.length > 0 && (
        <p className="mb-3 rounded-2xl bg-orange-50 p-3 font-semibold text-warn">
          ⚠ Hay {plural(pendientes.length, 'transferencia o pago de MP', 'transferencias o pagos de MP')} sin verificar por {money(pendientes.reduce((x, p) => x + p.amount, 0))}. Revisalos en "Hoy".
        </p>
      )}
      {enMozos.length > 0 && (
        <p className="mb-3 rounded-2xl bg-orange-50 p-3 font-semibold text-warn">
          ⚠ Los mozos todavía no te rindieron {money(enMozosTotal)} en efectivo. Pedíselo y confirmalo en "Hoy" antes de cerrar.
        </p>
      )}
      <div className="grid gap-3">
        <label className="grid gap-1">
          <span className="text-xs font-bold tracking-wide text-mut uppercase">Fondo inicial (cambio con el que se empezó)</span>
          <input className={inputClass} inputMode="numeric" value={fondo} onChange={(e) => setFondo(e.target.value.replace(/\D/g, ''))} placeholder="$0" />
        </label>
        <div className="rounded-2xl bg-white p-3">
          <div className="flex justify-between">
            <span>Efectivo cobrado (con lo que pagaron de deudas)</span>
            <b>{money(s.porMedio.efectivo)}</b>
          </div>
          {enMozosTotal > 0 && (
            <div className="flex justify-between">
              <span>Efectivo que todavía tienen los mozos (sin rendir)</span>
              <b>−{money(enMozosTotal)}</b>
            </div>
          )}
          {s.gastosCaja > 0 && (
            <div className="flex justify-between">
              <span>Gastos pagados con la caja</span>
              <b>−{money(s.gastosCaja)}</b>
            </div>
          )}
          <div className="flex justify-between text-lg">
            <span>Tendría que haber en la caja</span>
            <b>{money(esperado)}</b>
          </div>
        </div>
        <label className="grid gap-1">
          <span className="text-xs font-bold tracking-wide text-mut uppercase">Efectivo contado</span>
          <input className={inputClass} inputMode="numeric" value={contado} onChange={(e) => setContado(e.target.value.replace(/\D/g, ''))} placeholder="Contá la plata de la caja" />
        </label>
        {diff !== null && (
          <div className={`rounded-2xl p-3 text-center text-2xl font-extrabold ${diff === 0 ? 'bg-green-100 text-ok' : 'bg-red-100 text-bad'}`}>
            {diff === 0 ? 'Cierra justo ✔' : diff > 0 ? `Sobran ${money(diff)}` : `Faltan ${money(-diff)}`}
          </div>
        )}
        <p className="text-sm text-mut">
          Ganancia del día: <b>{money(s.ganancia)}</b> (cobrado {money(s.cobrado)} − gastos {money(s.gastos)}).
          {s.porMedio.cuenta > 0 && <> Quedaron {money(s.porMedio.cuenta)} anotados a cuenta: no es plata, están en "Anotados".</>}
          {s.porMedio.transferencia > 0 && <> Las transferencias ({money(s.porMedio.transferencia)}) están en la cuenta del banco, no en la caja.</>}
        </p>
        <Btn big disabled={counted === null} onClick={save}>
          Guardar cierre
        </Btn>
      </div>
    </Sheet>
  );
}
