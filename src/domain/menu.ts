// La carta: cambiar precios de a muchos (con redondeo), copiarla como texto para otro grupo y pegar una
// lista (de Excel o de "Copiar el menú").
import { DEFAULT_CATEGORY, categoryList, isDrinkCategory, norm, productComparator } from './categories';
import { parseMoney } from './money';
import type { Product } from './types';

/** Precio nuevo al subir (o bajar, con %) un porcentaje, redondeado al múltiplo de `step` más cercano. */
export function adjustPrice(price: number, percent: number, step: number): number {
  const raw = price * (1 + percent / 100);
  const rounded = step > 0 ? Math.round(raw / step) * step : Math.round(raw);
  return Math.max(0, rounded);
}

/** Cambios de precio para una lista de productos (solo los que efectivamente cambian). */
export function priceChanges(products: Product[], percent: number, step: number): Array<{ product: Product; price: number }> {
  return products
    .map((product) => ({ product, price: adjustPrice(product.price, percent, step) }))
    .filter((c) => c.price !== c.product.price);
}

/** Un campo de texto sin los separadores del formato (; tab y saltos de línea). */
const field = (s: string) => s.replace(/[;\t\r\n]/g, ' ').replace(/ {2,}/g, ' ').trim();

/** El menú como texto (Nombre;Precio;Categoría;cocina|directo;Descripción), para editarlo o pegarlo en otra cantina. */
export function menuAsText(products: Product[], order?: readonly string[]): string {
  return [...products]
    .sort(productComparator(order))
    .map((p) => [field(p.name), p.price, field(p.cat), p.station, field(p.desc ?? '')].join(';'))
    .join('\n');
}

/**
 * Filas de una planilla (Excel) a las mismas líneas que acepta "Pegar lista" (Nombre;Precio;Categoría;lugar;Descripción).
 * La fila de títulos no tiene precio numérico, así que después la descarta parseProductLines. Los precios con
 * decimales se redondean; las filas vacías se ignoran.
 */
export function rowsToText(rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  const cell = (v: unknown): string => (typeof v === 'number' && Number.isFinite(v) ? String(Math.round(v)) : v == null ? '' : field(String(v)));
  return rows
    .map((r) => {
      const cells = r.slice(0, 5).map(cell);
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      return cells.join(';');
    })
    .filter((l) => l.replace(/;/g, '').trim())
    .join('\n');
}

/** Un .csv o .txt: si no usa ; ni tabulaciones pero sí comas, las comas separan las columnas. */
export function delimitedToText(text: string): string {
  const clean = text.replace(/^\uFEFF/, '');
  if (/[;\t]/.test(clean) || !clean.includes(',')) return clean;
  return clean
    .split(/\r?\n/)
    .map((line) => line.replace(/"([^"]*)"|,/g, (_m, q: string | undefined) => (q !== undefined ? q : ';')))
    .join('\n');
}

/** Un renglón leído, con qué columnas opcionales vinieron realmente escritas. */
export interface ParsedLine {
  product: Omit<Product, 'id'>;
  given: { cat: boolean; station: boolean; desc: boolean };
}

/** Lee la lista pegada y recuerda qué columnas opcionales vinieron con algo escrito. */
export function parseProductLines(text: string): ParsedLine[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/\t|;/).map((x) => x.trim()))
    .filter(([name, price]) => name && parseMoney(price ?? '') !== null)
    .slice(0, 300)
    .map(([name, price, cat, station, ...rest]) => {
      const category = (cat || DEFAULT_CATEGORY).slice(0, 40);
      const stationGiven = station === 'directo' || station === 'cocina';
      const desc = rest.join(' ').trim().slice(0, 120);
      return {
        product: {
          name: name!.slice(0, 60),
          price: Math.min(parseMoney(price!)!, 10_000_000),
          ...(desc ? { desc } : {}),
          cat: category,
          station: stationGiven ? station : isDrinkCategory(category) ? 'directo' : 'cocina',
          stock: false,
          out: false,
          active: true,
        } satisfies Omit<Product, 'id'>,
        given: { cat: !!cat, station: stationGiven, desc: !!desc },
      };
    });
}

/**
 * Pegar una lista (por ejemplo, copiada de Excel o de "Copiar el menú"): Nombre;Precio;Categoría por renglón,
 * y opcionalmente "cocina" o "directo" (si no está, se deduce de la categoría) y la descripción.
 */
export function parseProductList(text: string): Array<Omit<Product, 'id'>> {
  return parseProductLines(text).map((l) => l.product);
}

/** Nombre para comparar productos ("Pizza común (media)" = "pizza comun (media)"). */
const key = (name: string) => norm(name).replace(/\s+/g, ' ').trim();

export interface CartaMerge {
  /** Productos de la carta nueva que no están. */
  add: Array<Omit<Product, 'id'>>;
  /** Productos que ya están y cambian de precio (o tenían precio 0). */
  update: Array<{ product: Product; price: number }>;
}

/**
 * Aplicar una carta (por ejemplo, la de Grupo Uno 2026/27) sobre la que ya hay: agrega lo que falta y, si
 * `prices` es true, actualiza los precios distintos. Nunca borra ni pisa con 0 un precio ya cargado.
 * Se compara por nombre (sin tildes ni mayúsculas), en cualquier categoría.
 */
export function mergeCarta(existing: Product[], carta: Array<Omit<Product, 'id'>>, prices: boolean): CartaMerge {
  const byName = new Map(existing.map((p) => [key(p.name), p]));
  const add: CartaMerge['add'] = [];
  const update: CartaMerge['update'] = [];
  for (const item of carta) {
    const found = byName.get(key(item.name));
    if (!found) add.push(item);
    else if (item.price > 0 && found.price !== item.price && (prices || found.price === 0)) update.push({ product: found, price: item.price });
  }
  return { add, update };
}

export interface ProductChange {
  product: Product;
  data: Partial<Pick<Product, 'price' | 'cat' | 'station' | 'desc' | 'orden'>>;
}

export interface ListMerge {
  add: Array<Omit<Product, 'id'>>;
  change: ProductChange[];
}

/**
 * Aplicar una lista pegada: lo nuevo se agrega; lo que ya está (mismo nombre) cambia de precio (si es > 0 y
 * distinto) y de categoría, lugar o descripción SOLO si esa columna vino escrita y es distinta. Nunca borra.
 */
export function mergeList(existing: Product[], lines: ParsedLine[]): ListMerge {
  const byName = new Map(existing.map((p) => [key(p.name), p]));
  const seen = new Set<string>();
  const add: ListMerge['add'] = [];
  const change: ListMerge['change'] = [];
  for (const { product: item, given } of lines) {
    const k = key(item.name);
    if (seen.has(k)) continue;
    seen.add(k);
    const found = byName.get(k);
    if (!found) {
      add.push(item);
      continue;
    }
    const data: ProductChange['data'] = {};
    if (item.price > 0 && item.price !== found.price) data.price = item.price;
    if (given.cat && item.cat !== found.cat) data.cat = item.cat;
    if (given.station && item.station !== found.station) data.station = item.station;
    if (given.desc && item.desc !== found.desc) data.desc = item.desc;
    if (Object.keys(data).length) change.push({ product: found, data });
  }
  return { add, change };
}

/** Los cambios de un producto en palabras: "$700 → $800 · pasa a cocina · descripción nueva · categoría: X". */
export function describeChange(c: ProductChange, fmt: (n: number) => string): string {
  const parts: string[] = [];
  const d = c.data;
  if (d.price !== undefined) parts.push(`${fmt(c.product.price)} → ${fmt(d.price)}`);
  if (d.station) parts.push(d.station === 'cocina' ? 'pasa a cocina' : 'se entrega directo');
  if (d.desc !== undefined) parts.push('descripción nueva');
  if (d.cat !== undefined) parts.push(`categoría: ${d.cat}`);
  return parts.join(' · ');
}

/** Un cambio que se ve en la lista (no solo de lugar en la carta). */
export const isVisibleChange = (c: ProductChange) => Object.keys(c.data).some((k) => k !== 'orden');

export interface ListOrder {
  /** Las categorías en el orden de la lista (las que no vinieron, después, como estaban). */
  cats: string[];
  /** Lugar de cada producto dentro de su categoría, por nombre. */
  orden: Map<string, number>;
}

/**
 * Si la lista es la carta entera (trae todas las categorías que hay hoy), la carta queda en el orden de la lista:
 * las categorías en el orden en que aparecen y, dentro de cada una, los productos en el orden de los renglones.
 * Así "bajar el Excel, mover filas y subirlo" ordena la carta. Una lista parcial (unos precios) no cambia el orden.
 */
export function orderFromList(existing: Product[], lines: ParsedLine[], current?: readonly string[]): ListOrder | null {
  const byName = new Map(existing.map((p) => [key(p.name), p]));
  const cats: string[] = [];
  const orden = new Map<string, number>();
  const count = new Map<string, number>();
  for (const { product: item, given } of lines) {
    const k = key(item.name);
    if (orden.has(k)) continue;
    const found = byName.get(k);
    const cat = given.cat || !found ? item.cat : found.cat;
    if (!cats.includes(cat)) cats.push(cat);
    const n = count.get(cat) ?? 0;
    orden.set(k, n);
    count.set(cat, n + 1);
  }
  if (!orden.size) return null;
  const hoy = new Set(existing.filter((p) => p.active).map((p) => p.cat));
  if ([...hoy].some((c) => !cats.includes(c))) return null;
  return { cats: [...cats, ...categoryList(existing, current).filter((c) => !cats.includes(c))], orden };
}

/** Suma el orden de la lista a los cambios: lo nuevo nace en su lugar y lo que ya está cambia de lugar si hace falta. */
export function applyListOrder(m: ListMerge, existing: Product[], order: ListOrder): ListMerge {
  const ordenOf = (name: string) => order.orden.get(key(name));
  const add = m.add.map((p) => {
    const o = ordenOf(p.name);
    return o === undefined ? p : { ...p, orden: o };
  });
  const change = new Map(m.change.map((c) => [c.product.id, { product: c.product, data: { ...c.data } }]));
  for (const p of existing) {
    const o = ordenOf(p.name);
    if (o === undefined || o === p.orden) continue;
    const c = change.get(p.id) ?? { product: p, data: {} };
    c.data.orden = o;
    change.set(p.id, c);
  }
  return { add, change: [...change.values()] };
}

/** ¿La lista deja la carta en otro orden que el de ahora? Si queda igual, no hace falta guardar nada del orden. */
export function changesOrder(existing: Product[], current: readonly string[] | undefined, order: ListOrder, merged: ListMerge): boolean {
  if (merged.add.length) return true; // lo nuevo va donde está en la lista
  const active = existing.filter((p) => p.active);
  const before = [...active].sort(productComparator(current)).map((p) => p.id);
  const data = new Map(merged.change.map((c) => [c.product.id, c.data]));
  const after = active
    .map((p) => ({ ...p, ...data.get(p.id) }))
    .sort(productComparator(order.cats))
    .map((p) => p.id);
  return before.join('|') !== after.join('|');
}
