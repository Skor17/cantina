// Orden del menú y búsqueda. Viene de la app anterior (catRank/byCat/prodCmp): primero las bebidas,
// después la comida (hamburguesas, pizzas, empanadas…) y el resto al final; dentro de una categoría,
// por nombre y, entre tamaños del mismo producto, de menor a mayor precio.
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

/** "Empanada Pollo (docena)" → "empanada pollo" */
const baseName = (n: string) => norm(n.replace(/\s*\([^)]*\)\s*$/, ''));

export function compareProducts(a: Product, b: Product): number {
  return (
    compareCategories(a.cat, b.cat) ||
    baseName(a.name).localeCompare(baseName(b.name), 'es') ||
    a.price - b.price ||
    a.name.localeCompare(b.name, 'es')
  );
}

/** Todas las palabras buscadas aparecen en el nombre o la categoría (sin importar tildes ni mayúsculas). */
export function matchesSearch(p: Pick<Product, 'name' | 'cat'>, query: string): boolean {
  const words = norm(query).split(/\s+/).filter(Boolean);
  const text = norm(`${p.name} ${p.cat}`);
  return words.every((w) => text.includes(w));
}

export function groupByCategory(products: Product[]): Array<{ cat: string; items: Product[] }> {
  const sorted = [...products].sort(compareProducts);
  const groups: Array<{ cat: string; items: Product[] }> = [];
  for (const p of sorted) {
    const cat = p.cat || DEFAULT_CATEGORY;
    const last = groups[groups.length - 1];
    if (last && last.cat === cat) last.items.push(p);
    else groups.push({ cat, items: [p] });
  }
  return groups;
}
