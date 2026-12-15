// Grilla de productos para tocar: buscador, categorías, cantidad elegida, "quedan 3" y agotados.
// La usan el mozo (pedidos de mesa) y la caja (venta directa y pedidos para retirar). Arriba de todo, lo más
// pedido del día, para tomar pedidos más rápido.
import { useMemo, useState } from 'react';
import { groupByCategory, isDrinkCategory, matchesSearch } from '../../domain/categories';
import { money } from '../../domain/money';
import type { Product } from '../../domain/types';
import { useCantina } from '../../data/store';
import { Empty, inputClass } from '../../ui/kit';

export function MenuPicker({ id, qty, onAdd, stickyTop = 'top-0' }: { id: string; qty: Record<string, number>; onAdd: (p: Product) => void; stickyTop?: string }) {
  const { products, stockLeft, isOut, orders, cantina } = useCantina();
  const [q, setQ] = useState('');
  const visible = useMemo(
    () => products.filter((p) => p.active && (!q.trim() || matchesSearch(p, q))),
    [products, q],
  );
  const top = useMemo(() => {
    if (q.trim()) return [];
    const count = new Map<string, number>();
    for (const o of orders) if (!o.voidedAt) for (const i of o.items) count.set(i.pid, (count.get(i.pid) ?? 0) + i.qty);
    return [...count.entries()]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([pid]) => products.find((p) => p.id === pid && p.active))
      .filter((p): p is Product => !!p)
      .slice(0, 6);
  }, [orders, products, q]);
  const groups = useMemo(() => {
    const g = groupByCategory(visible, cantina?.catOrder);
    return top.length >= 3 ? [{ cat: '⭐ Lo más pedido hoy', items: top }, ...g] : g;
  }, [visible, top, cantina?.catOrder]);
  const idFor = (i: number) => `cat-${id}-${i}`;

  return (
    <div>
      <div className={`sticky ${stickyTop} z-20 -mx-3 bg-bg px-3 pt-1 pb-2`}>
        <div className="relative">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="🔍 Buscar producto…"
            aria-label="Buscar producto"
            autoComplete="off"
            className={inputClass + ' pr-12'}
          />
          {q && (
            <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ('')} className="absolute top-1/2 right-1 h-11 w-11 -translate-y-1/2 text-xl text-mut">
              ✕
            </button>
          )}
        </div>
        {!q && groups.length > 1 && (
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
            {groups.map((g, i) => (
              <button
                key={g.cat}
                type="button"
                onClick={() => document.getElementById(idFor(i))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className={`flex-none rounded-full border-2 px-4 py-2 font-semibold ${isDrinkCategory(g.cat) ? 'border-blue-200 bg-blue-50' : 'border-line bg-white'}`}
              >
                {g.cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {!groups.length && <Empty>{q ? `Ningún producto coincide con "${q}".` : 'No hay productos. Se cargan en Más › Menú.'}</Empty>}
      {groups.map((g, i) => (
        <section key={g.cat} id={idFor(i)} className="scroll-mt-36">
          <h2 className="mt-4 mb-2 text-sm font-bold tracking-wide text-mut uppercase">{g.cat}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
            {g.items.map((p) => {
              const noPrice = p.price <= 0;
              const out = isOut(p) || noPrice;
              const left = stockLeft.get(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={out}
                  onClick={() => onAdd(p)}
                  className={`relative min-h-20 rounded-2xl border-2 p-2 text-center font-semibold active:scale-[.96] ${out ? 'border-line bg-gray-100 opacity-60' : qty[p.id] ? 'border-brand bg-teal-50' : 'border-line bg-white'}`}
                >
                  {qty[p.id] ? <span className="absolute -top-2 -right-2 min-w-8 rounded-full bg-brand px-2 py-1 text-sm text-white">{qty[p.id]}</span> : null}
                  <span className={out && !noPrice ? 'line-through' : ''}>{p.name}</span>
                  {p.desc && <small className="block text-xs leading-tight font-normal text-mut">{p.desc}</small>}
                  <small className="mt-1 block font-normal text-mut">{noPrice ? 'sin precio' : money(p.price)}</small>
                  {noPrice ? (
                    <small className="block font-bold text-warn">falta el precio</small>
                  ) : out ? (
                    <small className="block font-bold text-bad">AGOTADO</small>
                  ) : left?.low ? (
                    <small className="block font-bold text-warn">quedan {left.remaining}</small>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
