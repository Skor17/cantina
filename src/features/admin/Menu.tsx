// La carta: lo pueden editar las organizadoras y quien está en la caja, sin saber nada de sistemas.
// - Tocar el precio para cambiarlo ahí mismo; tocar el nombre para editar todo el producto.
// - "+ Agregar acá" en cada categoría; renombrar una categoría; sacar y volver a poner productos.
// - "Cambiar precios": subir (o bajar) un % todo el menú o una categoría, con redondeo y vista previa.
// - Copiar la carta como texto (para el grupo de la semana siguiente) e importar una lista.
// - Bajar la carta en Excel, editarla en la compu y subirla (muestra los cambios antes de aplicar; nunca borra).
//   Si el archivo trae la carta entera, la carta queda en el orden de las filas.
// - Cambiar el orden: las categorías (▲ ▼, o arriba de todo) y los productos dentro de cada una.
// - Cargar la carta de Grupo Uno 2026/27: solo la primera vez, con la carta vacía.
// - Combos para llevar: la descripción dice qué trae cada combo (se cambia tocando el nombre).
import { useMemo, useRef, useState } from 'react';
import { DEFAULT_CATEGORY, groupByCategory, isDrinkCategory, matchesSearch, moveItem, productComparator, renumber } from '../../domain/categories';
import { applyListOrder, changesOrder, describeChange, menuAsText, mergeCarta, mergeList, orderFromList, parseProductLines, priceChanges } from '../../domain/menu';
import { COMBOS_CAT, MENU_TEMPLATE } from '../../domain/template';
import { money, parseMoney } from '../../domain/money';
import type { Product, Station } from '../../domain/types';
import { importProducts, renameCategory, saveProduct, setCatOrder, setProductOrder, setProductOut, updatePrices, updateProducts } from '../../data/actions';
import { useCantina } from '../../data/store';
import { notify } from '../../lib/notify';
import { plural } from '../../lib/text';
import { Btn, Empty, Field, SectionTitle, Sheet, inputClass } from '../../ui/kit';
import { askConfirm, askText } from '../../lib/ask';
import { downloadCarta, readCartaFile } from './cartaFile';

type Editing = { product: Product } | { newIn: string } | null;

export function Menu() {
  const { session, products, cantina } = useCantina();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const [pricing, setPricing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [carta, setCarta] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [importText, setImportText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const active = products.filter((p) => p.active);
  const visible = q.trim() ? active.filter((p) => matchesSearch(p, q)) : active;
  const order = cantina?.catOrder;
  const inactive = products.filter((p) => !p.active).sort(productComparator(order));
  const sinPrecio = active.filter((p) => p.price <= 0);

  async function rename(cat: string, items: Product[]) {
    const name = await askText(`Nuevo nombre para la categoría "${cat}":`, cat, { ok: 'Cambiar nombre' });
    if (!name || !name.trim() || name.trim() === cat) return;
    const nuevo = name.trim().slice(0, 40);
    // si la carta tiene un orden elegido, la categoría conserva su lugar con el nombre nuevo
    const catOrder = order?.includes(cat) ? [...new Set(order.map((c) => (c === cat ? nuevo : c)))] : undefined;
    renameCategory(session.cid, items.map((p) => p.id), name, catOrder);
    notify(`✔ "${cat}" ahora se llama "${name.trim()}"`, 'ok');
  }

  return (
    <div className="pb-6">
      <p className="mb-2 text-sm text-mut">Tocá un precio para cambiarlo, o el nombre para editar el producto. Los cambios les llegan a todos al instante.</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn onClick={() => setEditing({ newIn: '' })}>+ Producto</Btn>
        <Btn variant="blue" onClick={() => setPricing(true)}>
          Cambiar precios
        </Btn>
      </div>
      {active.length > 1 && (
        <Btn variant="ghost" className="mt-2 w-full" onClick={() => setOrdering(true)}>
          ↕ Cambiar el orden de la carta
        </Btn>
      )}
      {!products.length && (
        <Btn variant="ghost" className="mt-2 w-full" onClick={() => setCarta(true)}>
          📋 Cargar la carta Grupo Uno 2026/27
        </Btn>
      )}
      {sinPrecio.length > 0 && (
        <p className="mt-2 rounded-2xl bg-orange-50 p-3 text-sm">
          <b className="text-warn">⚠ {plural(sinPrecio.length, 'producto sin precio', 'productos sin precio')}</b>: {sinPrecio.map((p) => p.name).join(', ')}. No se
          pueden vender hasta que les pongas precio (tocá donde dice "sin precio").
        </p>
      )}
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="🔍 Buscar en la carta…"
        aria-label="Buscar en la carta"
        className={inputClass + ' mt-2'}
      />

      {!active.length && <Empty>La carta está vacía. Agregá productos o importá una lista.</Empty>}
      {groupByCategory(visible, order).map((g) => (
        <section key={g.cat}>
          <div className="mt-5 mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold tracking-wide text-mut uppercase">{g.cat}</h2>
            <span className="flex gap-3 text-sm font-semibold">
              <button type="button" className="text-blue" onClick={() => void rename(g.cat, active.filter((p) => p.cat === g.cat))}>
                ✏️ Renombrar
              </button>
              <button type="button" className="text-blue" onClick={() => setEditing({ newIn: g.cat })}>
                + Agregar acá
              </button>
            </span>
          </div>
          {g.cat === COMBOS_CAT && <p className="mb-2 text-sm text-mut">Tocá el nombre de un combo para cambiar qué trae; el precio, tocando el precio.</p>}
          <div className="rounded-2xl bg-white">
            {g.items.map((p) => (
              <ProductRow key={p.id} product={p} onEdit={() => setEditing({ product: p })} />
            ))}
          </div>
        </section>
      ))}
      {q && !visible.length && <Empty>Ningún producto coincide con "{q}".</Empty>}

      {inactive.length > 0 && !q && (
        <>
          <SectionTitle>Sacados de la carta</SectionTitle>
          <div className="rounded-2xl bg-white">
            {inactive.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 border-b border-line p-2 last:border-0">
                <span className="text-mut">
                  {p.name} · {p.price > 0 ? money(p.price) : 'sin precio'}
                </span>
                <button type="button" className="rounded-lg px-2 py-1 text-sm font-semibold text-ok" onClick={() => saveProduct(session.cid, p.id, { ...strip(p), active: true })}>
                  Volver a poner
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="mt-6 mb-2 text-sm text-mut">
        <b>Para cambiar la carta:</b> Bajar la carta en Excel → editala en la compu → Subir la carta. Solo cambia lo que modificaste y agrega lo nuevo; nunca borra nada.
      </p>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv,.txt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          readCartaFile(file)
            .then((text) => {
              if (!parseProductLines(text).length) return notify('No encontré productos en ese archivo. Tiene que tener Nombre y Precio en cada renglón.', 'warn');
              setImportText(text);
              setImporting(true);
            })
            .catch((err: unknown) => notify(err instanceof Error ? err.message : 'No pude leer ese archivo.', 'warn'));
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        <Btn
          variant="ghost"
          disabled={!active.length}
          onClick={() => downloadCarta(products, cantina?.name ?? 'cantina', order).catch(() => notify('No pude armar el Excel. Probá de nuevo.', 'warn'))}
        >
          📥 Bajar la carta en Excel
        </Btn>
        <Btn variant="ghost" onClick={() => fileRef.current?.click()}>
          📂 Subir la carta (Excel)
        </Btn>
        <Btn variant="ghost" onClick={() => setImporting(true)}>
          📄 Pegar lista de precios
        </Btn>
        <Btn
          variant="ghost"
          disabled={!active.length}
          onClick={() => {
            void navigator.clipboard?.writeText(menuAsText(active, order));
            notify(`✔ Carta copiada (${active.length} productos). Mandásela al otro grupo y que la pegue en "Pegar lista de precios".`, 'ok');
          }}
        >
          Copiar la carta
        </Btn>
      </div>

      {editing && (
        <ProductSheet
          product={'product' in editing ? editing.product : null}
          defaultCat={'newIn' in editing ? editing.newIn : ''}
          onClose={() => setEditing(null)}
        />
      )}
      {pricing && <PriceSheet onClose={() => setPricing(false)} />}
      {carta && <CartaSheet onClose={() => setCarta(false)} />}
      {ordering && <OrdenSheet onClose={() => setOrdering(false)} />}
      <ImportSheet open={importing} text={importText} setText={setImportText} onClose={() => setImporting(false)} />
    </div>
  );
}

const strip = ({ id: _id, ...rest }: Product): Omit<Product, 'id'> => rest;

/** Un producto: nombre (abre la edición), precio editable con un toque y "hay / agotado". */
function ProductRow({ product: p, onEdit }: { product: Product; onEdit: () => void }) {
  const { session } = useCantina();
  const [draft, setDraft] = useState<string | null>(null);

  function savePrice() {
    if (draft === null) return;
    const n = parseMoney(draft);
    setDraft(null);
    if (n === null || n === p.price) return;
    updatePrices(session.cid, [{ id: p.id, price: n }]);
    notify(`✔ ${p.name}: ${money(n)}`, 'ok');
  }

  return (
    <div className="flex items-center gap-2 border-b border-line p-2 last:border-0">
      <button type="button" className="min-w-0 flex-1 text-left" onClick={onEdit}>
        <div className={`font-semibold ${p.out ? 'text-mut line-through' : ''}`}>{p.name}</div>
        {p.desc && <div className="text-sm text-ink/80">{p.desc}</div>}
        <div className="text-xs text-mut">
          {p.station === 'cocina' ? '🍳 pasa por cocina' : '🥤 se entrega directo'}
          {p.stock ? ' · 📦 stock' : ''}
        </div>
      </button>
      {draft === null ? (
        <button
          type="button"
          onClick={() => setDraft(p.price > 0 ? String(p.price) : '')}
          className={`rounded-xl border-2 px-3 py-2 font-bold tabular-nums ${p.price > 0 ? 'border-line' : 'border-warn text-warn'}`}
          aria-label={`Precio de ${p.name}: ${p.price > 0 ? money(p.price) : 'sin precio'}. Tocá para cambiarlo`}
        >
          {p.price > 0 ? money(p.price) : 'sin precio'}
        </button>
      ) : (
        <input
          autoFocus
          inputMode="numeric"
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
          onBlur={savePrice}
          onKeyDown={(e) => {
            if (e.key === 'Enter') savePrice();
            if (e.key === 'Escape') setDraft(null);
          }}
          aria-label={`Nuevo precio de ${p.name}`}
          className="w-28 rounded-xl border-2 border-blue px-2 py-2 text-right text-lg font-bold outline-none"
        />
      )}
      <button
        type="button"
        onClick={() => setProductOut(session.cid, p, !p.out)}
        className={`rounded-full border-2 px-3 py-2 text-sm font-bold ${p.out ? 'border-bad bg-red-100 text-bad' : 'border-line text-mut'}`}
      >
        {p.out ? 'AGOTADO' : 'Hay'}
      </button>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="grid gap-1 rounded-2xl bg-white p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(([v, label]) => (
        <button key={v} type="button" onClick={() => onChange(v)} className={`rounded-xl px-1 py-3 text-sm font-bold ${value === v ? 'bg-ink text-white' : 'text-mut'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function ProductSheet({ product, defaultCat, onClose }: { product: Product | null; defaultCat: string; onClose: () => void }) {
  const { session, products } = useCantina();
  const [name, setName] = useState(product?.name ?? '');
  const [desc, setDesc] = useState(product?.desc ?? '');
  const [price, setPrice] = useState(product ? String(product.price) : '');
  const [cat, setCat] = useState(product?.cat ?? defaultCat);
  const [station, setStation] = useState<Station>(product?.station ?? (defaultCat && isDrinkCategory(defaultCat) ? 'directo' : 'cocina'));
  const [stock, setStock] = useState(product?.stock ?? false);
  const cats = [...new Set(products.map((p) => p.cat))].sort();

  function save(active = product?.active ?? true) {
    const n = parseMoney(price);
    if (!name.trim() || n === null) return notify('Completá nombre y precio.', 'warn');
    const finalCat = cat.trim().slice(0, 40) || DEFAULT_CATEGORY;
    saveProduct(session.cid, product?.id ?? null, {
      name: name.trim().slice(0, 60),
      ...(desc.trim() ? { desc: desc.trim().slice(0, 120) } : {}),
      price: n,
      cat: finalCat,
      station,
      stock,
      out: product?.out ?? false,
      active,
      // conserva su lugar en la carta; si cambia de categoría, va al final de la nueva
      ...(product?.orden !== undefined && product.cat === finalCat ? { orden: product.orden } : {}),
    });
    notify(product ? (active ? '✔ Guardado' : `✔ "${product.name}" salió de la carta`) : `✔ "${name.trim()}" agregado a la carta`, 'ok');
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={product ? 'Editar producto' : 'Nuevo producto'}>
      <div className="grid gap-3">
        <Field label="Nombre">
          <input className={inputClass} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ej: Hamburguesa completa" autoFocus={!product} />
        </Field>
        <Field label="Precio (0 = todavía sin precio, no se puede vender)">
          <input className={inputClass} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ''))} placeholder="0" />
        </Field>
        <Field label="Descripción (opcional: qué trae, se ve al pedir y en la carta)">
          <input className={inputClass} value={desc} maxLength={120} onChange={(e) => setDesc(e.target.value)} placeholder="Ej: 1 pizza muzzarella + 6 empanadas" />
        </Field>
        <Field label="Categoría">
          <input
            className={inputClass}
            list="cats"
            value={cat}
            maxLength={40}
            onChange={(e) => {
              setCat(e.target.value);
              if (!product) setStation(isDrinkCategory(e.target.value) ? 'directo' : 'cocina');
            }}
            placeholder={DEFAULT_CATEGORY}
          />
          <datalist id="cats">
            {cats.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="¿Pasa por cocina?">
          <Segmented<Station> value={station} onChange={setStation} options={[['cocina', '🍳 Sí, se prepara'], ['directo', '🥤 No, se entrega directo']]} />
        </Field>
        <label className="flex items-center gap-3 rounded-2xl bg-white p-3">
          <input type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)} className="h-6 w-6" />
          <span>
            <b>Controlar cuánto hay por día</b>
            <span className="block text-sm text-mut">La caja carga el stock de hoy y se avisa cuando quedan pocos.</span>
          </span>
        </label>
        <Btn big onClick={() => save()}>
          Guardar
        </Btn>
        {product && (
          <Btn variant={product.active ? 'gray' : 'ok'} onClick={() => save(!product.active)}>
            {product.active ? 'Sacar de la carta' : 'Volver a poner en la carta'}
          </Btn>
        )}
      </div>
    </Sheet>
  );
}

const STEPS: Array<[number, string]> = [
  [0, 'Sin redondear'],
  [100, 'A $100'],
  [500, 'A $500'],
];

/** Subir (o bajar) los precios un porcentaje, con vista previa antes de aplicar. */
function PriceSheet({ onClose }: { onClose: () => void }) {
  const { session, products } = useCantina();
  const active = products.filter((p) => p.active);
  const cats = [...new Set(active.map((p) => p.cat))].sort();
  const [scope, setScope] = useState('');
  const [pctText, setPctText] = useState('10');
  const [step, setStep] = useState(100);
  const pct = Number(pctText.replace(',', '.'));
  const valid = Number.isFinite(pct) && pct !== 0 && pct > -90 && pct <= 300;
  // en el mismo orden que la carta, para que la vista previa se lea fácil
  const { cantina } = useCantina();
  const target = (scope ? active.filter((p) => p.cat === scope) : active).sort(productComparator(cantina?.catOrder));
  const changes = useMemo(() => (valid ? priceChanges(target, pct, step) : []), [valid, target, pct, step]);

  async function apply() {
    if (!changes.length) return;
    if (!(await askConfirm(`¿Cambiar ${changes.length === 1 ? 'el precio de 1 producto' : `${changes.length} precios`}?`, { ok: 'Cambiar' }))) return;
    updatePrices(session.cid, changes.map((c) => ({ id: c.product.id, price: c.price })));
    notify(`✔ ${plural(changes.length, 'precio actualizado', 'precios actualizados')}`, 'ok');
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Cambiar precios">
      <div className="grid gap-3">
        <Field label="¿Qué precios?">
          <select className={inputClass} value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">Toda la carta ({active.length} productos)</option>
            {cats.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="¿Cuánto? (en %; para bajar, con signo menos)">
          <div className="flex items-center gap-2">
            <input className={inputClass} inputMode="decimal" value={pctText} onChange={(e) => setPctText(e.target.value.replace(/[^\d.,-]/g, '').slice(0, 6))} />
            <span className="text-2xl font-bold">%</span>
          </div>
        </Field>
        <Segmented<string> value={String(step)} onChange={(v) => setStep(Number(v))} options={STEPS.map(([s, l]) => [String(s), l])} />
        <div className="rounded-2xl bg-white p-3">
          {!valid ? (
            <p className="text-mut">Escribí un porcentaje (por ejemplo 10).</p>
          ) : !changes.length ? (
            <p className="text-mut">Con ese redondeo no cambia ningún precio.</p>
          ) : (
            <>
              <p className="mb-1 font-semibold">Así quedan ({plural(changes.length, 'producto', 'productos')}):</p>
              {changes.slice(0, 8).map((c) => (
                <div key={c.product.id} className="flex justify-between text-sm">
                  <span>{c.product.name}</span>
                  <span className="tabular-nums">
                    <span className="text-mut line-through">{money(c.product.price)}</span> → <b>{money(c.price)}</b>
                  </span>
                </div>
              ))}
              {changes.length > 8 && <p className="mt-1 text-sm text-mut">…y {changes.length - 8} más</p>}
            </>
          )}
        </div>
        <Btn big disabled={!changes.length} onClick={apply}>
          Aplicar
        </Btn>
      </div>
    </Sheet>
  );
}

function ImportSheet({ open, text, setText, onClose }: { open: boolean; text: string; setText: (t: string) => void; onClose: () => void }) {
  const { session, products, cantina } = useCantina();
  const lines = parseProductLines(text);
  // lo que ya está (mismo nombre) cambia; lo nuevo se agrega. Nunca borra nada.
  const m = mergeList(products, lines);
  // si es la carta entera (ej. el Excel bajado, con las filas movidas), la carta queda en ese orden
  const order = orderFromList(products, lines, cantina?.catOrder);
  const ordered = order ? applyListOrder(m, products, order) : m;
  // (si queda en el mismo orden que ahora, no se guarda nada del orden)
  const reorders = !!order && changesOrder(products, cantina?.catOrder, order, ordered);
  const withOrder = reorders ? ordered : m;
  const nothing = !m.add.length && !m.change.length && !reorders;
  return (
    <Sheet open={open} onClose={onClose} title="Cambios en la carta">
      <p className="mb-2 text-mut">
        Un producto por renglón: <b>Nombre;Precio;Categoría;cocina o directo;Descripción</b> (lo del final es opcional). Para editar la carta entera:
        tocá Copiar la carta, cambiala donde quieras (notas, Excel) y pegala acá.
      </p>
      <textarea
        className={inputClass + ' h-48 font-mono text-base'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'Pizza común;9500;Pizzas' + String.fromCharCode(10) + 'Pepsi lata;1800;Gaseosas'}
      />
      <p className="my-2 font-semibold">
        {nothing ? 'Nada para cambiar todavía' : `${plural(m.change.length, 'producto cambia', 'productos cambian')} · ${plural(m.add.length, 'producto nuevo', 'productos nuevos')}`}
      </p>
      {reorders && <p className="mb-2 rounded-2xl bg-blue-50 p-2 text-sm font-semibold text-blue">↕ La carta queda en el orden de la lista (categorías y productos).</p>}
      {!nothing && (
        <div className="mb-2 max-h-48 overflow-y-auto rounded-2xl bg-white p-2 text-sm">
          {m.change.map((c) => (
            <div key={c.product.id} className="flex justify-between gap-2">
              <b>{c.product.name}</b>
              <span className="text-right">{describeChange(c, money)}</span>
            </div>
          ))}
          {m.add.map((p) => (
            <div key={p.cat + p.name} className="flex justify-between gap-2">
              <span>
                ＋ {p.name} <span className="text-mut">({p.cat})</span>
              </span>
              <b className="tabular-nums">{money(p.price)}</b>
            </div>
          ))}
        </div>
      )}
      <Btn
        big
        disabled={nothing}
        onClick={() => {
          if (withOrder.add.length) importProducts(session.cid, withOrder.add);
          if (withOrder.change.length) updateProducts(session.cid, withOrder.change.map((c) => ({ id: c.product.id, data: c.data })));
          if (order && reorders) setCatOrder(session.cid, order.cats);
          notify(
            `✔ ${plural(m.change.length, 'producto cambiado', 'productos cambiados')}, ${plural(m.add.length, 'producto agregado', 'productos agregados')}${reorders ? ', y la carta quedó en el orden de la lista' : ''}`,
            'ok',
          );
          setText('');
          onClose();
        }}
      >
        Aplicar
      </Btn>
    </Sheet>
  );
}

/** Cargar la carta Grupo Uno 2026/27: agrega lo que falta y, si se elige, actualiza precios. Nunca borra nada. */
function CartaSheet({ onClose }: { onClose: () => void }) {
  const { session, products } = useCantina();
  const [prices, setPrices] = useState(false);
  const m = useMemo(() => mergeCarta(products, MENU_TEMPLATE, prices), [products, prices]);
  const nothing = !m.add.length && !m.update.length;

  function apply() {
    if (m.add.length) importProducts(session.cid, m.add);
    if (m.update.length) updatePrices(session.cid, m.update.map((u) => ({ id: u.product.id, price: u.price })));
    notify(`✔ Carta cargada: ${plural(m.add.length, 'producto nuevo', 'productos nuevos')}, ${plural(m.update.length, 'precio cambiado', 'precios cambiados')}`, 'ok');
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Carta Grupo Uno 2026/27">
      <div className="grid gap-3">
        <p className="text-mut">
          Comidas con los precios de la última temporada y bebidas con los precios sugeridos 2026/27. Lo que ya está cargado no se borra. Los productos que
          dicen "sin precio" (tostado, choclo…) hay que completarlos.
        </p>
        <label className="flex items-center gap-3 rounded-2xl bg-white p-3">
          <input type="checkbox" checked={prices} onChange={(e) => setPrices(e.target.checked)} className="h-6 w-6" />
          <span>
            <b>Actualizar también los precios</b>
            <span className="block text-sm text-mut">Si lo destildás, solo agrega los productos que faltan (y completa los que no tenían precio).</span>
          </span>
        </label>
        <div className="max-h-72 overflow-y-auto rounded-2xl bg-white p-3 text-sm">
          {nothing && <p className="text-mut">Ya está todo cargado así.</p>}
          {m.add.length > 0 && (
            <>
              <p className="font-semibold">Se agregan ({m.add.length}):</p>
              {m.add.map((p) => (
                <div key={p.cat + p.name} className="flex justify-between gap-2">
                  <span className={p.active ? '' : 'text-mut'}>
                    {p.name}
                    {!p.active && ' (sacado de la carta, opcional)'}
                  </span>
                  <span className="tabular-nums">{p.price > 0 ? money(p.price) : 'sin precio'}</span>
                </div>
              ))}
            </>
          )}
          {m.update.length > 0 && (
            <>
              <p className="mt-2 font-semibold">Cambian de precio ({m.update.length}):</p>
              {m.update.map((u) => (
                <div key={u.product.id} className="flex justify-between gap-2">
                  <span>{u.product.name}</span>
                  <span className="tabular-nums">
                    <span className="text-mut line-through">{money(u.product.price)}</span> → <b>{money(u.price)}</b>
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
        <Btn big disabled={nothing} onClick={apply}>
          Cargar
        </Btn>
      </div>
    </Sheet>
  );
}

/**
 * Cambiar el orden de la carta (así la ven los mozos, la caja y los clientes en el QR): las categorías con ▲ ▼ o
 * ⤒ (arriba de todo), y tocando una categoría, sus productos. Cada toque se guarda al instante.
 */
function OrdenSheet({ onClose }: { onClose: () => void }) {
  const { session, products, cantina } = useCantina();
  const [open, setOpen] = useState<string | null>(null);
  const order = cantina?.catOrder;
  const groups = groupByCategory(
    products.filter((p) => p.active),
    order,
  );
  const cats = groups.map((g) => g.cat);

  function moveCat(from: number, to: number) {
    const next = moveItem(cats, from, to);
    // las categorías que hoy no tienen productos conservan su lugar guardado (al final)
    setCatOrder(session.cid, [...next, ...(order ?? []).filter((c) => !next.includes(c))]);
  }

  function moveProduct(items: Product[], from: number, to: number) {
    setProductOrder(session.cid, renumber(moveItem(items, from, to)));
  }

  return (
    <Sheet open onClose={onClose} title="Orden de la carta">
      <p className="mb-3 text-mut">
        Así ven la carta los mozos, la caja y los clientes (QR). Con <b>▲ ▼</b> movés una categoría y con <b>⤒</b> la ponés primera. Tocá el nombre de una
        categoría para ordenar sus productos.
      </p>
      <ol className="grid gap-2">
        {groups.map((g, i) => (
          <li key={g.cat} className="rounded-2xl bg-white">
            <div className="flex items-center gap-1 p-1 pl-3">
              <button type="button" className="min-w-0 flex-1 py-2 text-left font-bold" aria-expanded={open === g.cat} onClick={() => setOpen(open === g.cat ? null : g.cat)}>
                {open === g.cat ? '▾' : '▸'} {g.cat} <span className="font-normal text-mut">({g.items.length})</span>
              </button>
              <Arrow label={`Poner ${g.cat} primera`} disabled={i === 0} onClick={() => moveCat(i, 0)}>
                ⤒
              </Arrow>
              <Arrow label={`Subir ${g.cat}`} disabled={i === 0} onClick={() => moveCat(i, i - 1)}>
                ▲
              </Arrow>
              <Arrow label={`Bajar ${g.cat}`} disabled={i === groups.length - 1} onClick={() => moveCat(i, i + 1)}>
                ▼
              </Arrow>
            </div>
            {open === g.cat && (
              <ol className="border-t border-line">
                {g.items.map((p, k) => (
                  <li key={p.id} className="flex items-center gap-1 border-b border-line py-1 pr-1 pl-6 last:border-0">
                    <span className="min-w-0 flex-1">{p.name}</span>
                    <Arrow label={`Subir ${p.name}`} disabled={k === 0} onClick={() => moveProduct(g.items, k, k - 1)}>
                      ▲
                    </Arrow>
                    <Arrow label={`Bajar ${p.name}`} disabled={k === g.items.length - 1} onClick={() => moveProduct(g.items, k, k + 1)}>
                      ▼
                    </Arrow>
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-mut">Lo nuevo que se agrega va al final de su categoría (o de la carta, si es una categoría nueva): movelo desde acá.</p>
      <Btn big className="mt-3" onClick={onClose}>
        Listo
      </Btn>
    </Sheet>
  );
}

function Arrow({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-11 w-11 flex-none rounded-xl border-2 border-line text-lg font-bold active:scale-95 disabled:opacity-25"
    >
      {children}
    </button>
  );
}
