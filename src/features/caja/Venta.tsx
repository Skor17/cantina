// Vender en la caja. Dos formas:
// - Paga ahora: venta directa (una botella de agua, una gaseosa). Se cobra en el momento y no es de ninguna mesa.
// - Encargue / para retirar: pedido a nombre de alguien (por WhatsApp o en persona), para ahora o para otro
//   momento; se paga al encargarlo, al retirarlo o queda a cuenta. Si lleva comida, va a cocina y desde acá se
//   le avisa por WhatsApp cuando está listo. Los encargues sin cobrar de otros días siguen en la lista.
// Además, "Ingreso extra": plata que no es de la carta (la recaudación de la pileta, por ejemplo), que también
// entra solo por la caja.
// Con la prop `cantina` (solapa "Cantina" del puesto Cocina / Cantina) es lo mismo, menos "Ingreso extra"
// (la plata de la pileta y otros ingresos entra solo por la caja). El WhatsApp de pedidos atiende en la Cantina.
import { useEffect, useMemo, useRef, useState } from 'react';
import { hhmm } from '../../domain/jornada';
import { money } from '../../domain/money';
import { findPedidoInText } from '../../domain/pedidoLink';
import { toggleInCart, cartToItems, itemsTotal, needsKitchen, orderStatus, qtyByProduct, type CartLine } from '../../domain/orders';
import { DELIVER_BUTTON, buildOrder } from '../../domain/orders';
import { changeFor } from '../../domain/payments';
import { tabKeyOf } from '../../domain/tabs';
import { EXTRA_CAT, EXTRA_CONCEPTS } from '../../domain/template';
import type { Order } from '../../domain/types';
import { cajaSale, markDelivered, type PaymentPart } from '../../data/actions';
import { formatJornada } from '../../domain/jornada';
import { parseMoney } from '../../domain/money';
import { nextSeq } from '../../domain/orders';
import { readJSON, writeJSON } from '../../lib/storage';
import { useCantina } from '../../data/store';
import { now } from '../../lib/clock';
import { notify } from '../../lib/notify';
import { IMPORT_EVENT, markImported, stashImport, takeImport } from '../../lib/importPedido';
import { usePersisted } from '../../lib/usePersisted';
import { Btn, Sheet, inputClass } from '../../ui/kit';
import { EnvioLine } from '../shared/OrderCard';
import { Composer, useSendOrder, type Dest } from '../mesas/Composer';
import { TableView, avisarListo } from '../mesas/TableView';
import { CartLines } from '../shared/Cart';
import { MenuPicker } from '../shared/MenuPicker';
import { PayPanel } from '../shared/PayPanel';
import { WhatsappPedidos } from '../shared/WhatsappPedidos';
import { askConfirm } from '../../lib/ask';

export function Venta({ cantina: modoCantina = false }: { cantina?: boolean }) {
  const { session, me, products, productsById, cantina, tabs, puesto } = useCantina();
  const [cart, setCart] = usePersisted<CartLine[]>(`cantina-venta-${session.cid}`, []);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'ahora' | 'retirar'>('ahora');
  const [name, setName] = useState('');
  const [openTab, setOpenTab] = useState<string | null>(null);
  const [composer, setComposer] = useState<Dest | null>(null);
  const [pasting, setPasting] = useState(false);
  const [para, setPara] = useState('');
  const [envio, setEnvio] = useState(false);
  const [dir, setDir] = useState('');
  const [tel, setTel] = useState('');
  const [extra, setExtra] = useState(false);
  const build = useSendOrder();
  const cartRef = useRef(cart);
  cartRef.current = cart;

  // pedido de un cliente que llegó por WhatsApp: se carga para revisarlo y guardarlo
  useEffect(() => {
    if (!products.length) return; // esperar a tener la carta
    const apply = async () => {
      const p = takeImport(session.cid);
      if (!p) return;
      const lines: CartLine[] = p.items
        .filter((it) => productsById[it.id]?.active)
        .map((it) => ({ key: Math.random().toString(36).slice(2, 10), pid: it.id, qty: it.qty, note: '' }));
      if (!lines.length) return notify('Ese pedido no tiene productos de la carta actual.', 'warn');
      // había una venta a medio armar: no se pisa sin preguntar
      if (cartRef.current.length && !(await askConfirm(`Tenés productos cargados en Vender. ¿Los borro y cargo el pedido de ${p.name || 'WhatsApp'}?`, { ok: 'Borrar y cargar' }))) {
        return notify('Terminá la venta que estabas armando y después tocá de nuevo el link del pedido.', 'info');
      }
      setCart(lines);
      setName(p.name);
      setMode('retirar');
      setOpen(true);
      const missing = p.items.length - lines.length;
      const before = markImported(session.cid, p, now());
      if (before) notify(`⚠ Este pedido de ${p.name || 'WhatsApp'} ya se había cargado a las ${hhmm(before)}. Fijate que no esté repetido antes de guardarlo.`, 'warn');
      else notify(`📲 Pedido de ${p.name || 'WhatsApp'} cargado: revisalo y tocá "Guardar pedido para retirar".${missing ? ' Algún producto ya no está en la carta.' : ''}`, 'info');
    };
    const run = () => void apply();
    run();
    window.addEventListener(IMPORT_EVENT, run);
    return () => window.removeEventListener(IMPORT_EVENT, run);
  }, [products.length, productsById, session.cid, setCart]);

  const { items } = cartToItems(cart, productsById);
  const total = itemsTotal(items);
  const count = items.reduce((s, i) => s + i.qty, 0);
  const kitchen = cantina?.kitchenScreen !== false && needsKitchen(items);

  function reset() {
    setCart([]);
    setName('');
    setPara('');
    setEnvio(false);
    setDir('');
    setTel('');
    setMode('ahora');
    setOpen(false);
    // arriba está la lista "Para retirar": que quede a la vista para la próxima venta
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function chargeNow(parts: PaymentPart[]) {
    if (!me) return;
    const order = build(cart, 'caja', null, name.trim().slice(0, 40) || null, '');
    if (!order) return;
    // fuera del puesto de caja (la Cantina), el efectivo hay que rendirlo a la caja
    cajaSale(session.cid, order, parts, me, puesto !== 'caja');
    const cash = parts.find((p) => p.method === 'efectivo');
    const change = cash?.received ? changeFor(cash.amount, cash.received) : 0;
    notify(`✔ Venta ${order.code}: ${money(order.total)}${change ? ` · vuelto ${money(change)}` : ''}${order.kitchen ? ' · pedido a cocina' : ''}`, 'ok');
    reset();
  }

  async function saveForPickup() {
    const who = name.trim().slice(0, 40);
    if (!who) return notify('Escribí a nombre de quién es el pedido.', 'warn');
    if (envio && (!dir.trim() || !tel.trim())) return notify('Para el envío a domicilio hacen falta la dirección y el teléfono.', 'warn');
    // mismo nombre = misma cuenta: si son dos personas distintas, que se distingan
    const key = tabKeyOf({ id: '', lugar: 'retirar', mesa: null, cliente: who });
    if (tabs.some((t) => t.key === key) && !(await askConfirm(`Ya hay un pedido sin cobrar a nombre de ${who}. Se van a cobrar juntos. ¿Es la misma persona? (Si no, tocá "No" y agregale la inicial del apellido.)`, { ok: 'Sí, es la misma', cancel: 'No' }))) return;
    const note = para.trim() ? `Para: ${para.trim()}` : '';
    if (build(cart, 'retirar', null, who, note, envio ? { dir, tel } : undefined)) reset();
  }

  return (
    <div className="pb-28">
      <ParaRetirar onCobrar={setOpenTab} />
      <div className="mb-3 grid grid-cols-2 gap-2">
        {!modoCantina && (
          <Btn variant="ghost" onClick={() => setExtra(true)}>
            🏊 Ingreso extra (pileta…)
          </Btn>
        )}
        {cantina?.whatsapp && (
          <Btn variant="ghost" onClick={() => setPasting(true)}>
            📋 Pegar pedido de WhatsApp
          </Btn>
        )}
        {modoCantina && <WhatsappPedidos />}
      </div>
      {!modoCantina && extra && <ExtraSheet onClose={() => setExtra(false)} />}
      <PasteSheet open={pasting} onClose={() => setPasting(false)} />
      <MenuPicker id="venta" qty={qtyByProduct(cart)} onAdd={(p) => setCart((c) => toggleInCart(c, p.id))} stickyTop="top-[3.6rem]" />
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-30 px-3">
          <Btn big className="mx-auto flex max-w-xl items-center justify-between px-5 shadow-xl" onClick={() => setOpen(true)}>
            <span>
              🛒 {count} · {money(total)}
            </span>
            <span>Seguir ›</span>
          </Btn>
        </div>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Venta">
        <CartLines cart={cart} setCart={setCart} />
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1" role="tablist">
          {(
            [
              ['ahora', '💵 Paga ahora'],
              ['retirar', '📦 Encargue / retirar'],
            ] as const
          ).map(([m, label]) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`rounded-xl py-3 font-bold ${mode === m ? 'bg-ink text-white' : 'text-mut'}`}>
              {label}
            </button>
          ))}
        </div>
        {(mode === 'retirar' || kitchen) && (
          <input
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            placeholder={mode === 'retirar' ? 'A nombre de… (ej: Juan, el del WhatsApp)' : 'Nombre para llamarlo cuando esté listo (opcional)'}
            aria-label="Nombre del cliente"
            className={inputClass + ' mt-3'}
          />
        )}
        {mode === 'retirar' && (
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1" role="tablist" aria-label="Cómo lo recibe">
            {(
              [
                [false, '🏃 Lo retira'],
                [true, '🛵 Envío a domicilio'],
              ] as const
            ).map(([v, label]) => (
              <button key={label} type="button" role="tab" aria-selected={envio === v} onClick={() => setEnvio(v)} className={`rounded-xl py-3 font-bold ${envio === v ? 'bg-brand text-white' : 'text-mut'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        {mode === 'retirar' && envio && (
          <>
            <input value={dir} maxLength={120} onChange={(e) => setDir(e.target.value)} placeholder="Dirección (calle, número, barrio)" aria-label="Dirección del envío" className={inputClass + ' mt-2'} />
            <input value={tel} maxLength={25} inputMode="tel" onChange={(e) => setTel(e.target.value)} placeholder="Teléfono (para avisarle por WhatsApp)" aria-label="Teléfono del cliente" className={inputClass + ' mt-2'} />
          </>
        )}
        {mode === 'retirar' && (
          <input
            value={para}
            maxLength={80}
            onChange={(e) => setPara(e.target.value)}
            placeholder={envio ? '¿Para cuándo? (ej: sábado 20 hs)' : '¿Para cuándo? y teléfono (ej: sábado 20 hs · 343 501 8450)'}
            aria-label="Para cuándo es el encargue"
            className={inputClass + ' mt-2'}
          />
        )}
        <div className="mt-4">
          {mode === 'ahora' ? (
            items.length > 0 && <PayPanel key={total} amount={total} confirmLabel={`Cobrar ${money(total)}`} onConfirm={chargeNow} defaultDeudor={name} />
          ) : (
            <>
              <p className="mb-3 text-sm text-mut">
                Queda en la lista de arriba{kitchen ? ' y va a cocina' : ''}. Se cobra cuando lo retiran, o antes si ya pagó (tocá "Cobrar" en la lista). También puede quedar a cuenta.
              </p>
              <Btn big disabled={!items.length || !name.trim() || (envio && (!dir.trim() || !tel.trim()))} onClick={saveForPickup}>
                Guardar pedido para retirar · {money(total)}
              </Btn>
            </>
          )}
        </div>
      </Sheet>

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

/** Pedidos para retirar (y ventas en caja con comida) que todavía no se entregaron o no se cobraron. */
export function pendingPickups(orders: Order[]): Order[] {
  return orders
    .filter((o) => (o.lugar === 'retirar' || (o.lugar === 'caja' && o.kitchen)) && !o.voidedAt && (o.closedAt === null || !o.deliveredAt))
    .sort((a, b) => a.sentAt - b.sentAt);
}

function ParaRetirar({ onCobrar }: { onCobrar: (tabKey: string) => void }) {
  const { session, me, orders, olderPickups, cantina } = useCantina();
  const pending = [...olderPickups, ...pendingPickups(orders)];
  if (!pending.length) return null;
  return (
    <section className="mb-3 rounded-2xl border-2 border-line bg-white p-2">
      <h2 className="px-1 text-sm font-bold tracking-wide text-mut uppercase">Encargues y para retirar ({pending.length})</h2>
      {pending.map((o) => {
        const st = orderStatus(o);
        const unpaid = o.closedAt === null;
        return (
          <div key={o.id} className="flex flex-wrap items-center gap-2 border-t border-line py-2 first-of-type:border-0">
            <div className="min-w-0 flex-1 px-1">
              <b>{o.cliente ?? 'Sin nombre'}</b> <span className="text-mut">· {o.code}</span>
              <div className="text-sm text-mut">
                {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')} · {money(o.total)} ·{' '}
                {unpaid ? <b className="text-brand">paga al retirar</b> : <span className="text-ok">pagado</span>}
                {olderPickups.includes(o) ? ` · encargado el ${formatJornada(o.jornada)}` : ''}
              </div>
              <EnvioLine o={o} />
              {o.note && <div className="text-sm font-semibold">📝 {o.note}</div>}
            </div>
            {(st === 'nuevo' || st === 'preparando') && <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-bold text-orange-800">🔥 en cocina</span>}
            {st === 'listo' && (
              <>
                <span className="rounded-full bg-green-100 px-3 py-1 text-sm font-bold text-green-800">✅ listo</span>
                <Btn variant="ghost" onClick={() => avisarListo(o, cantina?.name ?? 'la cantina')}>
                  📲 {o.envio ? 'Avisar que salió' : 'Avisar'}
                </Btn>
              </>
            )}
            {unpaid ? (
              <Btn onClick={() => onCobrar(tabKeyOf(o))}>Cobrar</Btn>
            ) : (
              st === 'listo' && (
                <Btn variant="ok" onClick={() => me && markDelivered(session.cid, o, me.id, 'cliente')}>
                  {DELIVER_BUTTON.cliente}
                </Btn>
              )
            )}
          </div>
        );
      })}
    </section>
  );
}

/** Pegar el mensaje del cliente cuando el link no abre la app (en iPhone se abre en Safari). */
function PasteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session } = useCantina();
  const [text, setText] = useState('');
  const found = useMemo(() => findPedidoInText(text), [text]);
  const otherCantina = !!found && found.cid !== session.cid;

  function load() {
    if (!found || otherCantina) return;
    setText('');
    onClose();
    stashImport(found.cid, found.pedido); // "Vender" lo carga para revisarlo
  }

  return (
    <Sheet open={open} onClose={onClose} title="Pegar pedido de WhatsApp">
      <p className="mb-2 text-sm text-mut">
        En WhatsApp mantené apretado el mensaje del cliente y tocá <b>Copiar</b>. Después mantené apretado acá abajo y tocá <b>Pegar</b>.
      </p>
      <textarea className={inputClass + ' h-40 text-base'} value={text} onChange={(e) => setText(e.target.value)} placeholder="Pegá el mensaje acá" aria-label="Mensaje del cliente" />
      {text.trim() && !found && <p className="mt-2 text-sm font-semibold text-warn">No encuentro el pedido en ese texto. Solo se cargan solos los pedidos armados desde la carta online (el link o el QR): traen un link al final. Si el cliente escribió a mano, cargalo vos acá en Vender.</p>}
      {otherCantina && <p className="mt-2 text-sm font-semibold text-bad">Ese pedido es para otra cantina.</p>}
      <Btn big className="mt-3" disabled={!found || otherCantina} onClick={load}>
        {found && !otherCantina ? `Cargar el pedido de ${found.pedido.name || 'WhatsApp'}` : 'Cargar el pedido'}
      </Btn>
    </Sheet>
  );
}

/**
 * Ingreso extra: plata que no es de la carta (pileta, alquiler, donación…). Se guarda como una venta en la caja
 * con un solo renglón (categoría "Ingresos extra"), así entra en la caja del día, en el cierre y en los reportes.
 */
function ExtraSheet({ onClose }: { onClose: () => void }) {
  const { session, me, cantina, orders, jornada } = useCantina();
  const [concepto, setConcepto] = useState('Entradas pileta');
  const [monto, setMonto] = useState('');
  const n = parseMoney(monto) ?? 0;

  function save(parts: PaymentPart[]) {
    if (!me || !concepto.trim() || n <= 0) return;
    const seqKey = `cantina-seq-${session.cid}-${jornada}-${me.id}`;
    const seq = nextSeq(orders, me.id, jornada, readJSON<number>(seqKey, 0));
    writeJSON(seqKey, seq);
    const order = buildOrder({
      jornada, staff: me, seq, lugar: 'caja', mesa: null, cliente: null, note: '', now: now(), practice: cantina?.practice === true,
      items: [{ pid: 'extra', name: concepto.trim().slice(0, 60), price: n, qty: 1, cat: EXTRA_CAT, station: 'directo', note: '' }],
    });
    cajaSale(session.cid, order, parts, me);
    notify(`✔ Ingreso extra: ${concepto.trim()} ${money(n)}`, 'ok');
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Ingreso extra">
      <p className="mb-2 text-sm text-mut">Plata que entra a la caja y no es de la carta: las entradas de la pileta, por ejemplo. Cuenta en la caja del día y en los reportes.</p>
      <div className="mb-2 flex flex-wrap gap-2">
        {EXTRA_CONCEPTS.map((c) => (
          <button key={c} type="button" onClick={() => setConcepto(c)} className={`rounded-full border-2 px-3 py-2 text-sm font-semibold ${concepto === c ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>
            {c}
          </button>
        ))}
      </div>
      <input className={inputClass} value={concepto} maxLength={60} onChange={(e) => setConcepto(e.target.value)} placeholder="Concepto (ej: Entradas pileta turno tarde)" aria-label="Concepto" />
      <input className={inputClass + ' mt-2'} inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="Monto total $" aria-label="Monto" />
      <div className="mt-3">{n > 0 && concepto.trim() && <PayPanel key={n} amount={n} confirmLabel={`Guardar ingreso de ${money(n)}`} onConfirm={save} />}</div>
    </Sheet>
  );
}
