// Sumar un pedido a una mesa (o abrirla): tocar productos, revisar y enviar a cocina.
// Funciona igual sin señal: el pedido queda guardado en el celular y sube solo.
import { useState } from 'react';
import { money } from '../../domain/money';
import { toggleInCart, buildOrder, cartToItems, itemsTotal, needsKitchen, nextSeq, qtyByProduct, type CartLine } from '../../domain/orders';
import { tabKeyOf } from '../../domain/tabs';
import type { Lugar, Order } from '../../domain/types';
import { sendOrder } from '../../data/actions';
import { useCantina } from '../../data/store';
import { now } from '../../lib/clock';
import { notify } from '../../lib/notify';
import { readJSON, writeJSON } from '../../lib/storage';
import { usePersisted } from '../../lib/usePersisted';
import { Btn, Sheet, inputClass } from '../../ui/kit';
import { CartLines } from '../shared/Cart';
import { MenuPicker } from '../shared/MenuPicker';
import { askConfirm } from '../../lib/ask';

export interface Dest {
  lugar: Exclude<Lugar, 'caja'>;
  mesa: number | null;
  cliente: string | null;
  label: string;
}

/** Arma un pedido y lo envía (los de venta directa en caja los guarda la caja junto con su cobro). */
export function useSendOrder() {
  const { session, me, cantina, orders, productsById, jornada, isOut, sync, puesto } = useCantina();
  return (cart: CartLine[], lugar: Lugar, mesa: number | null, cliente: string | null, note: string, envio?: { dir: string; tel: string }): Omit<Order, 'id'> | null => {
    if (!me) return null;
    const { items, removed } = cartToItems(cart, productsById, isOut);
    if (removed.length) notify(`Se quitó del pedido: ${removed.join(', ')} (agotado).`, 'warn');
    if (!items.length) return null;
    const seqKey = `cantina-seq-${session.cid}-${jornada}-${me.id}`;
    const seq = nextSeq(orders, me.id, jornada, readJSON<number>(seqKey, 0));
    writeJSON(seqKey, seq);
    const order = buildOrder({
      jornada, staff: me, seq, items, lugar, mesa, cliente, note, now: now(),
      useKitchen: cantina?.kitchenScreen !== false,
      practice: cantina?.practice === true,
      // con coordinación: lo que carga Coordinación va directo a cocina; lo demás espera que lo manden
      coordinated: cantina?.coordina === true && puesto === 'coordinacion',
    });
    if (envio && lugar === 'retirar') {
      order.envio = envio.dir.trim().slice(0, 120);
      order.tel = envio.tel.trim().slice(0, 25);
    }
    if (lugar !== 'caja') {
      sendOrder(session.cid, order);
      const where = order.kitchen ? (cantina?.coordina && !order.coordAt ? 'a Coordinación' : 'a cocina') : 'a la cuenta';
      notify(
        sync.connected
          ? `✔ ${order.code} enviado ${where} (${lugar === 'mesa' ? `Mesa ${mesa}` : cliente})`
          : `✔ ${order.code} guardado en el celular. Llega a cocina cuando vuelva la señal: si tarda, usá "Mostrar".`,
        'ok',
      );
    }
    return order;
  };
}

export function Composer({ dest, onClose }: { dest: Dest; onClose: () => void }) {
  const { session, productsById, tabs, cantina, puesto } = useCantina();
  const key = tabKeyOf({ id: '', ...dest });
  const [cart, setCart] = usePersisted<CartLine[]>(`cantina-cart-${session.cid}-${key}`, []);
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const send = useSendOrder();
  const existing = tabs.find((t) => t.key === key);

  const { items } = cartToItems(cart, productsById);
  const count = items.reduce((s, i) => s + i.qty, 0);
  const kitchen = cantina?.kitchenScreen !== false && needsKitchen(items);

  function submit() {
    if (send(cart, dest.lugar, dest.mesa, dest.cliente, note)) {
      setCart([]);
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-bg px-3 pb-32">
      <div className="sticky top-0 z-30 -mx-3 flex h-14 items-center gap-2 bg-ink px-3 text-white">
        <button type="button" onClick={onClose} aria-label="Volver" className="h-11 w-11 text-2xl">
          ←
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-bold">{dest.label}</div>
          <div className="text-xs text-white/80">{existing ? `Se suma a la cuenta (${money(existing.total)})` : dest.lugar === 'mesa' ? 'Mesa nueva' : 'Pedido nuevo'}</div>
        </div>
      </div>
      <MenuPicker id="pedido" qty={qtyByProduct(cart)} onAdd={(p) => setCart((c) => toggleInCart(c, p.id))} stickyTop="top-14" />

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-[env(safe-area-inset-bottom)] z-30 px-3 pb-3">
          <Btn big className="mx-auto flex max-w-xl items-center justify-between px-5 shadow-xl" onClick={() => setOpen(true)}>
            <span>
              🛒 {count} · {money(itemsTotal(items))}
            </span>
            <span>Ver pedido ›</span>
          </Btn>
        </div>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title={`Pedido · ${dest.label}`}>
        <CartLines cart={cart} setCart={setCart} />
        <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Nota para cocina (opcional)" className={inputClass + ' mt-3 text-base'} />
        <div className="my-3 flex justify-between text-2xl font-extrabold">
          <span>Total</span>
          <span>{money(itemsTotal(items))}</span>
        </div>
        <Btn big onClick={submit} disabled={!items.length}>
          {kitchen ? (cantina?.coordina && puesto !== 'coordinacion' ? 'Enviar a Coordinación' : 'Enviar a cocina') : 'Agregar a la cuenta'}
        </Btn>
        <Btn
          variant="ghost"
          className="mt-2 w-full"
          onClick={async () => {
            if (await askConfirm('¿Vaciar el pedido?', { ok: 'Vaciar', danger: true })) {
              setCart([]);
              setOpen(false);
            }
          }}
        >
          Vaciar
        </Btn>
      </Sheet>
    </div>
  );
}

/** Elegir el número de mesa antes de tomar el pedido. */
export function NewTableSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (d: Dest) => void }) {
  const { tabs } = useCantina();
  const [mesa, setMesa] = useState('');
  const n = Number(mesa);
  const valid = n >= 1 && n <= 999;
  const already = valid ? tabs.find((t) => t.lugar === 'mesa' && t.mesa === n) : undefined;

  function go() {
    if (!valid) return;
    setMesa('');
    onPick({ lugar: 'mesa', mesa: n, cliente: null, label: `Mesa ${n}` });
  }

  return (
    <Sheet open={open} onClose={onClose} title="¿Qué mesa?">
      <label className="flex items-center gap-3 rounded-2xl border-2 border-line bg-white px-4 focus-within:border-blue">
        <span className="text-lg font-extrabold whitespace-nowrap">Mesa nº</span>
        <input
          autoFocus
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={3}
          value={mesa}
          onChange={(e) => setMesa(e.target.value.replace(/\D/g, '').slice(0, 3))}
          onKeyDown={(e) => e.key === 'Enter' && go()}
          placeholder="—"
          aria-label="Número de mesa"
          className="w-full bg-transparent py-3 text-3xl font-extrabold outline-none focus-visible:outline-none"
        />
      </label>
      {already && <p className="mt-2 font-semibold text-blue">La mesa {n} ya está abierta ({already.waiters.map((w) => w.name).join(', ')}): el pedido se suma a su cuenta.</p>}
      <Btn big className="mt-4" disabled={!valid} onClick={go}>
        Elegir productos ›
      </Btn>
    </Sheet>
  );
}
