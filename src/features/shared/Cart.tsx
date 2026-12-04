// Líneas del pedido en armado: cantidades y nota por producto (ej. "sin cebolla").
import { useState } from 'react';
import { money } from '../../domain/money';
import { changeQty, setLineNote, type CartLine } from '../../domain/orders';
import { useCantina } from '../../data/store';
import { Empty, inputClass } from '../../ui/kit';

export function CartLines({ cart, setCart }: { cart: CartLine[]; setCart: (f: (c: CartLine[]) => CartLine[]) => void }) {
  const { productsById } = useCantina();
  const [editing, setEditing] = useState<string | null>(null);
  if (!cart.length) return <Empty>Tocá productos para agregarlos.</Empty>;
  return (
    <div className="grid gap-2">
      {cart.map((l) => {
        const p = productsById[l.pid];
        if (!p) return null;
        return (
          <div key={l.key} className="rounded-2xl bg-white p-3">
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <div className="font-semibold">{p.name}</div>
                {l.note && editing !== l.key && <div className="text-sm font-semibold text-warn">📝 {l.note}</div>}
              </div>
              <button type="button" aria-label={`Quitar uno de ${p.name}`} onClick={() => setCart((c) => changeQty(c, l.key, -1))} className="h-11 w-11 rounded-xl border-2 border-line text-2xl font-bold">
                −
              </button>
              <b className="w-6 text-center text-lg">{l.qty}</b>
              <button type="button" aria-label={`Agregar uno de ${p.name}`} onClick={() => setCart((c) => changeQty(c, l.key, 1))} className="h-11 w-11 rounded-xl border-2 border-line text-2xl font-bold">
                +
              </button>
              <span className="w-20 text-right">{money(p.price * l.qty)}</span>
            </div>
            {editing === l.key ? (
              <input
                autoFocus
                className={inputClass + ' mt-2 text-base'}
                value={l.note}
                maxLength={80}
                placeholder="Nota (ej: sin cebolla)"
                onChange={(e) => setCart((c) => setLineNote(c, l.key, e.target.value))}
                onBlur={() => setEditing(null)}
                onKeyDown={(e) => e.key === 'Enter' && setEditing(null)}
              />
            ) : (
              <button type="button" onClick={() => setEditing(l.key)} className="mt-1 text-sm font-semibold text-blue">
                {l.note ? 'Cambiar nota' : '+ Nota'}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
