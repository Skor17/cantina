import { describe, expect, it } from 'vitest';
import { catRank, compareProducts, groupByCategory, isDrinkCategory, matchesSearch } from './categories';
import type { Product } from './types';

const p = (name: string, price: number, cat: string): Product => ({ id: name, name, price, cat, station: 'cocina', stock: false, out: false, active: true });

describe('categorías', () => {
  it('bebidas primero, comida después, el resto al final', () => {
    expect(catRank('Bebidas')).toBeLessThan(catRank('Hamburguesas'));
    expect(catRank('Hamburguesas')).toBeLessThan(catRank('Varios'));
    expect(isDrinkCategory('Gaseosas')).toBe(true);
    expect(isDrinkCategory('Cafetería')).toBe(true);
    expect(isDrinkCategory('Pizzas')).toBe(false);
  });

  it('ordena tamaños del mismo producto de menor a mayor precio', () => {
    const list = [p('Empanada Pollo (docena)', 12000, 'Empanadas'), p('Empanada Pollo (unidad)', 1200, 'Empanadas'), p('Empanada Pollo (½ docena)', 6500, 'Empanadas')];
    expect([...list].sort(compareProducts).map((x) => x.price)).toEqual([1200, 6500, 12000]);
  });

  it('agrupa por categoría en orden', () => {
    const groups = groupByCategory([p('Hamburguesa', 5500, 'Comida'), p('Agua', 1500, 'Bebida'), p('Gaseosa', 2000, 'Bebida')]);
    expect(groups.map((g) => g.cat)).toEqual(['Bebida', 'Comida']);
    expect(groups[0]!.items.map((x) => x.name)).toEqual(['Agua', 'Gaseosa']);
  });

  it('busca sin tildes ni mayúsculas, por nombre o categoría', () => {
    const lomo = p('Lomito Completo', 8000, 'Sándwiches');
    expect(matchesSearch(lomo, 'lomito')).toBe(true);
    expect(matchesSearch(lomo, 'SANDWICH comp')).toBe(true);
    expect(matchesSearch(lomo, 'pizza')).toBe(false);
  });
});
