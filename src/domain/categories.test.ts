import { describe, expect, it } from 'vitest';
import { catRank, categoryList, compareProducts, groupByCategory, isDrinkCategory, matchesSearch, moveItem, productComparator, renumber } from './categories';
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

describe('orden elegido de la carta', () => {
  const carta = [p('Pepsi', 1800, 'Gaseosas'), p('Agua', 1500, 'Gaseosas'), p('Pizza', 9000, 'Pizzas'), p('Combo 1', 12000, 'Combos'), p('Alfajor', 900, 'Kiosco')];
  const cats = (order?: string[]) => groupByCategory(carta, order).map((g) => g.cat);

  it('sin elegir nada, el orden de siempre: bebidas primero', () => {
    expect(cats()).toEqual(['Gaseosas', 'Combos', 'Pizzas', 'Kiosco']);
  });

  it('las categorías elegidas van primero, en ese orden, y las demás al final como siempre', () => {
    expect(cats(['Combos', 'Pizzas', 'Gaseosas', 'Kiosco'])).toEqual(['Combos', 'Pizzas', 'Gaseosas', 'Kiosco']);
    expect(cats(['Combos'])).toEqual(['Combos', 'Gaseosas', 'Pizzas', 'Kiosco']);
  });

  it('dentro de una categoría, primero los que tienen lugar (0, 1…) y los nuevos al final, por nombre', () => {
    const list = [p('Pepsi', 1800, 'Gaseosas'), { ...p('Sprite', 1800, 'Gaseosas'), orden: 0 }, { ...p('Coca', 2000, 'Gaseosas'), orden: 1 }, p('Agua', 1500, 'Gaseosas')];
    expect([...list].sort(productComparator()).map((x) => x.name)).toEqual(['Sprite', 'Coca', 'Agua', 'Pepsi']);
    expect([...list].sort(compareProducts).map((x) => x.name)).toEqual(['Sprite', 'Coca', 'Agua', 'Pepsi']);
  });

  it('lista de categorías para ordenar (guarda las que hoy no tienen productos) y mover', () => {
    expect(categoryList(carta, ['Helados', 'Combos'])).toEqual(['Combos', 'Gaseosas', 'Pizzas', 'Kiosco', 'Helados']);
    expect(moveItem(['a', 'b', 'c', 'd'], 2, 0)).toEqual(['c', 'a', 'b', 'd']);
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 9)).toEqual(['a', 'b', 'c']);
  });

  it('renumerar: solo escribe los que cambian de lugar', () => {
    expect(renumber([{ id: 'x', orden: 0 }, { id: 'y' }, { id: 'z', orden: 1 }])).toEqual([{ id: 'y', orden: 1 }, { id: 'z', orden: 2 }]);
  });
});
