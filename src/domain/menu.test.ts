import { describe, expect, it } from 'vitest';
import { adjustPrice, menuAsText, parseProductList, priceChanges } from './menu';
import type { Product } from './types';

const p = (name: string, price: number, cat = 'Comida', station: Product['station'] = 'cocina'): Product =>
  ({ id: name, name, price, cat, station, stock: false, out: false, active: true });

describe('cambiar precios', () => {
  it('sube un porcentaje y redondea al múltiplo más cercano', () => {
    expect(adjustPrice(5500, 10, 100)).toBe(6100); // 6050 → 6100
    expect(adjustPrice(1200, 15, 100)).toBe(1400); // 1380 → 1400
    expect(adjustPrice(1200, 15, 500)).toBe(1500);
    expect(adjustPrice(1999, 0, 0)).toBe(1999);
    expect(adjustPrice(1000, -10, 100)).toBe(900); // también baja
  });

  it('lista solo lo que cambia', () => {
    const changes = priceChanges([p('Hamburguesa', 5500), p('Agua', 1000)], 2, 100);
    expect(changes.map((c) => [c.product.name, c.price])).toEqual([['Hamburguesa', 5600]]);
  });
});

describe('copiar y pegar la carta', () => {
  it('lo copiado se vuelve a pegar igual (con cocina / directo)', () => {
    const menu = [p('Pancho', 1500, 'Panchos'), p('Helado palito', 600, 'Helados', 'directo')];
    const back = parseProductList(menuAsText(menu));
    // sale ordenado como en el menú (por categoría)
    expect(back.map((x) => [x.name, x.price, x.cat, x.station])).toEqual([
      ['Helado palito', 600, 'Helados', 'directo'],
      ['Pancho', 1500, 'Panchos', 'cocina'],
    ]);
  });

  it('acepta columnas de Excel, deduce bebidas y saltea renglones sin precio', () => {
    const list = parseProductList('Gaseosa\t$ 2.000\tBebidas\nTítulo sin precio\nPapas;3000;Comida');
    expect(list.map((x) => [x.name, x.price, x.station])).toEqual([
      ['Gaseosa', 2000, 'directo'],
      ['Papas', 3000, 'cocina'],
    ]);
  });
});
