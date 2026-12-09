// La carta: cambiar precios de a muchos (con redondeo), copiarla como texto para otro grupo y pegar una
// lista (de Excel o de "Copiar el menú").
import { DEFAULT_CATEGORY, compareProducts, isDrinkCategory, norm } from './categories';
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

/** El menú como texto (Nombre;Precio;Categoría;cocina|directo), para pegarlo en otra cantina. */
export function menuAsText(products: Product[]): string {
  return [...products]
    .sort(compareProducts)
    .map((p) => [p.name, p.price, p.cat, p.station].join(';'))
    .join('\n');
}

/**
 * Pegar una lista (por ejemplo, copiada de Excel o de "Copiar el menú"): Nombre;Precio;Categoría por renglón,
 * y opcionalmente "cocina" o "directo" (si no está, se deduce de la categoría).
 */
export function parseProductList(text: string): Array<Omit<Product, 'id'>> {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/\t|;/).map((x) => x.trim()))
    .filter(([name, price]) => name && parseMoney(price ?? '') !== null)
    .slice(0, 300)
    .map(([name, price, cat, station]) => {
      const category = (cat || DEFAULT_CATEGORY).slice(0, 40);
      return {
        name: name!.slice(0, 60),
        price: Math.min(parseMoney(price!)!, 10_000_000),
        cat: category,
        station: station === 'directo' || station === 'cocina' ? station : isDrinkCategory(category) ? 'directo' : 'cocina',
        stock: false,
        out: false,
        active: true,
      } satisfies Omit<Product, 'id'>;
    });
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
