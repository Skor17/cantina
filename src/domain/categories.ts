// Orden del menú y búsqueda. El orden de siempre viene de la app anterior (catRank/byCat/prodCmp): primero las
// bebidas, después la comida (hamburguesas, pizzas, empanadas…) y el resto al final; dentro de una categoría,
// por nombre y, entre tamaños del mismo producto, de menor a mayor precio. La caja lo puede cambiar (Más › Carta
// › Cambiar el orden): el orden de las categorías se guarda en la cantina (catOrder) y el de los productos en
// cada producto (orden).
import type { Product } from './types';

const DRINK_KEYS = ['gaseosa', 'refresco', 'agua', 'jugo', 'bebida', 'cerveza', 'vino', 'sidra', 'espumante', 'trago', 'licor', 'fernet', 'batido', 'cafe', 'infusion'];
// en el orden de la carta de Grupo Uno: combos para llevar arriba, después la comida, lo de la tarde, postres y kiosco
const FOOD_KEYS = [
  'combo', 'comida', 'pizza', 'tarta', 'empanada', 'sandwich', 'hamburg', 'papas', 'picada', 'pancho', 'snack',
  'tardes', 'postre', 'dulce', 'helado', 'kiosco',
];

export const DEFAULT_CATEGORY = 'Otros';

/** Minúsculas y sin tildes, para comparar y buscar. */
export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function catRank(cat: string): number {
  const c = norm(cat || DEFAULT_CATEGORY);
  const d = DRINK_KEYS.findIndex((k) => c.includes(k));
  if (d >= 0) return d;
  const f = FOOD_KEYS.findIndex((k) => c.includes(k));
  return f >= 0 ? 100 + f : 200;
}

export const isDrinkCategory = (cat: string) => catRank(cat) < 100;

export function compareCategories(a: string, b: string): number {
  return catRank(a) - catRank(b) || (a || DEFAULT_CATEGORY).localeCompare(b || DEFAULT_CATEGORY, 'es');
}

/** Orden de las categorías: primero las elegidas (en ese orden) y las demás al final, en el orden de siempre. */
export function categoryComparator(order?: readonly string[]): (a: string, b: string) => number {
  const pos = new Map((order ?? []).map((c, i) => [c, i] as const));
  return (a, b) => {
    const ia = pos.get(a || DEFAULT_CATEGORY);
    const ib = pos.get(b || DEFAULT_CATEGORY);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return compareCategories(a, b);
  };
}

/** "Empanada Pollo (docena)" → "empanada pollo" */
const baseName = (n: string) => norm(n.replace(/\s*\([^)]*\)\s*$/, ''));

/** Orden de la carta: por categoría y, dentro, por el lugar elegido (los que no tienen, al final, por nombre). */
export function productComparator(order?: readonly string[]): (a: Product, b: Product) => number {
  const cats = categoryComparator(order);
  return (a, b) =>
    cats(a.cat, b.cat) ||
    // (si ninguno tiene lugar, Infinity − Infinity da NaN, que cuenta como "iguales")
    (a.orden ?? Infinity) - (b.orden ?? Infinity) ||
    baseName(a.name).localeCompare(baseName(b.name), 'es') ||
    a.price - b.price ||
    a.name.localeCompare(b.name, 'es');
}

/** El orden de siempre (sin el orden de categorías elegido). */
export const compareProducts = productComparator();

/** Todas las palabras buscadas aparecen en el nombre o la categoría (sin importar tildes ni mayúsculas). */
export function matchesSearch(p: Pick<Product, 'name' | 'cat'>, query: string): boolean {
  const words = norm(query).split(/\s+/).filter(Boolean);
  const text = norm(`${p.name} ${p.cat}`);
  return words.every((w) => text.includes(w));
}

export function groupByCategory(products: Product[], order?: readonly string[]): Array<{ cat: string; items: Product[] }> {
  const sorted = [...products].sort(productComparator(order));
  const groups: Array<{ cat: string; items: Product[] }> = [];
  for (const p of sorted) {
    const cat = p.cat || DEFAULT_CATEGORY;
    const last = groups[groups.length - 1];
    if (last && last.cat === cat) last.items.push(p);
    else groups.push({ cat, items: [p] });
  }
  return groups;
}

/** Las categorías en el orden de la carta (las que tienen productos activos), más las guardadas que hoy no tienen. */
export function categoryList(products: Product[], order?: readonly string[]): string[] {
  const shown = groupByCategory(products.filter((p) => p.active), order).map((g) => g.cat);
  return [...shown, ...(order ?? []).filter((c) => !shown.includes(c))];
}

/** Mueve un elemento de la lista (`to`: nuevo lugar). Devuelve una lista nueva. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x as T);
  return out;
}

/** El lugar de cada producto según la lista (0, 1, 2…): solo los que cambian. */
export function renumber(items: ReadonlyArray<Pick<Product, 'id' | 'orden'>>): Array<{ id: string; orden: number }> {
  return items.map((p, i) => ({ id: p.id, orden: i, before: p.orden })).filter((x) => x.before !== x.orden).map(({ id, orden }) => ({ id, orden }));
}
