// Menú público para clientes (sin login): ven la carta con precios, arman su pedido para retirar y lo
// mandan por WhatsApp ya escrito. No guarda nada en la base: solo lee el menú que publica la caja.
import { doc, onSnapshot, type DocumentData } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_CATEGORY } from '../../domain/categories';
import { money } from '../../domain/money';
import { encodePedido, pedidoMessage } from '../../domain/pedidoLink';
import { db } from '../../data/firebase';
import { usePersisted } from '../../lib/usePersisted';
import { Logo, SLOGAN } from '../../ui/Brand';
import { Btn, Empty, inputClass } from '../../ui/kit';

interface MenuItem {
  id: string;
  n: string;
  p: number;
  c: string;
  o: boolean;
  d: string;
}
interface Menu {
  name: string;
  whatsapp: string;
  items: MenuItem[];
}

/** Lo que viene de la base se valida antes de mostrarlo (es un documento público). */
function toMenu(d: DocumentData | undefined): Menu | null {
  if (!d || typeof d.name !== 'string' || !Array.isArray(d.items)) return null;
  const items = d.items
    .filter((x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object')
    .filter((x: Record<string, unknown>) => typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x.id) && typeof x.n === 'string' && typeof x.p === 'number')
    .map((x: Record<string, unknown>) => ({ id: x.id as string, n: String(x.n).slice(0, 60), p: x.p as number, c: typeof x.c === 'string' && x.c ? x.c.slice(0, 40) : DEFAULT_CATEGORY, o: x.o === true, d: typeof x.d === 'string' ? x.d.slice(0, 120) : '' }));
  return { name: d.name.slice(0, 60), whatsapp: typeof d.whatsapp === 'string' ? d.whatsapp.replace(/\D/g, '').slice(0, 15) : '', items };
}

export function PublicMenu({ cid }: { cid: string }) {
  const [menu, setMenu] = useState<Menu | null | 'missing'>(null);
  const [cart, setCart] = usePersisted<Record<string, number>>(`cantina-pedido-cliente-${cid}`, {});
  const [name, setName] = usePersisted<string>('cantina-nombre-cliente', '');
  const [bad, setBad] = useState(false);

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'publicMenus', cid),
        (s) => setMenu(toMenu(s.data()) ?? 'missing'),
        () => setMenu('missing'),
      ),
    [cid],
  );

  const groups = useMemo(() => {
    if (!menu || menu === 'missing') return [];
    // las categorías en el orden en que vienen: la caja publica la carta ya ordenada (como la eligieron)
    const by = new Map<string, MenuItem[]>();
    for (const it of menu.items) by.set(it.c, [...(by.get(it.c) ?? []), it]);
    return [...by.entries()];
  }, [menu]);

  if (menu === null) return <Center>Cargando la carta…</Center>;
  if (menu === 'missing') return <Center>No encontramos esta carta. Pedile el link de nuevo a la cantina.</Center>;

  const byId = new Map(menu.items.map((i) => [i.id, i]));
  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ item: byId.get(id), qty }))
    .filter((l): l is { item: MenuItem; qty: number } => !!l.item && !l.item.o && l.qty > 0);
  const total = lines.reduce((s, l) => s + l.qty * l.item.p, 0);
  const change = (id: string, d: number) =>
    setCart((c) => {
      const qty = Math.max(0, Math.min(50, (c[id] ?? 0) + d));
      const next = { ...c };
      if (qty) next[id] = qty;
      else delete next[id];
      return next;
    });

  function send() {
    if (!menu || menu === 'missing' || !lines.length) return;
    const who = name.trim().slice(0, 40);
    if (!who) {
      setBad(true);
      return;
    }
    const link = `${location.origin}/#/pedido/${cid}/${encodePedido({ name: who, items: lines.map((l) => ({ id: l.item.id, qty: l.qty })) })}`;
    const text = pedidoMessage({ cantinaName: menu.name, name: who, lines: lines.map((l) => ({ name: l.item.n, qty: l.qty, price: l.item.p })), link });
    setCart({}); // el pedido ya salió: la próxima vez que abran la carta arranca vacía
    window.location.href = `https://wa.me/${menu.whatsapp}?text=${encodeURIComponent(text)}`;
  }

  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-3 pb-40">
      <header className="franja-bottom sticky top-0 z-20 -mx-3 flex items-center gap-3 bg-ink px-4 py-2 text-white">
        <span className="flex h-12 w-16 flex-none items-center justify-center rounded-lg bg-white p-1">
          <Logo className="max-h-full w-auto" />
        </span>
        <span className="min-w-0">
          <h1 className="truncate text-xl font-extrabold">{menu.name}</h1>
          <span className="block text-xs text-white/80">{SLOGAN}</span>
        </span>
      </header>
      {!menu.items.length && <Empty>La carta todavía está vacía.</Empty>}
      {groups.map(([cat, items]) => (
        <section key={cat}>
          <h2 className="mt-5 mb-2 text-sm font-bold tracking-wide text-mut uppercase">{cat}</h2>
          <div className="rounded-2xl bg-white">
            {items.map((it) => (
              <div key={it.id} className={`flex items-center gap-2 border-b border-line p-3 last:border-0 ${it.o ? 'opacity-50' : ''}`}>
                <span className="flex-1">
                  <span className={`font-semibold ${it.o ? 'line-through' : ''}`}>{it.n}</span>
                  {it.d && <span className="block text-sm">{it.d}</span>}
                  <span className="block text-sm text-mut">{it.o ? 'agotado' : money(it.p)}</span>
                </span>
                {!it.o && menu.whatsapp && (
                  <span className="flex items-center gap-2">
                    {cart[it.id] ? (
                      <>
                        <button type="button" aria-label={`Quitar uno de ${it.n}`} onClick={() => change(it.id, -1)} className="h-11 w-11 rounded-xl border-2 border-line text-2xl font-bold">
                          −
                        </button>
                        <b className="w-6 text-center">{cart[it.id]}</b>
                      </>
                    ) : null}
                    <button type="button" aria-label={`Agregar ${it.n}`} onClick={() => change(it.id, 1)} className="h-11 w-11 rounded-xl bg-brand text-2xl font-bold text-white">
                      +
                    </button>
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {!menu.whatsapp && <p className="mt-6 text-center text-mut">Para pedir, acercate a la caja.</p>}

      {menu.whatsapp && lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-2xl">
          <div className="mx-auto grid max-w-2xl gap-2">
            <input
              value={name}
              maxLength={40}
              onChange={(e) => {
                setName(e.target.value);
                setBad(false);
              }}
              placeholder="Tu nombre (para retirar el pedido)"
              aria-label="Tu nombre"
              className={`${inputClass} ${bad ? 'shake border-bad bg-red-50' : ''}`}
            />
            <Btn big onClick={send} className="flex items-center justify-between px-5">
              <span>Pedir por WhatsApp</span>
              <span>{money(total)} ›</span>
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center p-6 text-center text-mut">{children}</div>;
}
