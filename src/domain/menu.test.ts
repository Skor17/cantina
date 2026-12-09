import { describe, expect, it } from 'vitest';
import { adjustPrice, menuAsText, mergeCarta, parseProductList, priceChanges } from './menu';
import { COMBOS_CAT, MENU_TEMPLATE } from './template';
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
    // sale ordenado como en la carta de Grupo Uno (panchos antes que helados)
    expect(back.map((x) => [x.name, x.price, x.cat, x.station])).toEqual([
      ['Pancho', 1500, 'Panchos', 'cocina'],
      ['Helado palito', 600, 'Helados', 'directo'],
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

describe('carta Grupo Uno 2026/27', () => {
  it('no tiene productos repetidos y los precios son válidos', () => {
    const names = MENU_TEMPLATE.map((x) => x.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const x of MENU_TEMPLATE) {
      expect(Number.isInteger(x.price) && x.price >= 0).toBe(true);
      expect(x.name.length).toBeLessThanOrEqual(60);
      expect((x.desc ?? '').length).toBeLessThanOrEqual(120);
      expect(x.cat.length).toBeLessThanOrEqual(40);
    }
  });

  it('trae combos para llevar con descripción, empanadas y kiosco', () => {
    const combos = MENU_TEMPLATE.filter((x) => x.cat === COMBOS_CAT);
    expect(combos.length).toBeGreaterThan(0);
    expect(combos.every((x) => x.desc)).toBe(true);
    expect(MENU_TEMPLATE.some((x) => /empanada/i.test(x.cat))).toBe(true);
    expect(MENU_TEMPLATE.some((x) => /kiosco/i.test(x.cat))).toBe(true);
  });

  it('al cargarla agrega lo que falta y actualiza precios, sin pisar con 0', () => {
    const agua = MENU_TEMPLATE.find((x) => /^agua/i.test(x.name))!;
    const tostado = MENU_TEMPLATE.find((x) => x.price === 0)!;
    const existing = [p(agua.name.toUpperCase(), 1), p(tostado.name, 4000)];
    const m = mergeCarta(existing, MENU_TEMPLATE, true);
    expect(m.update).toEqual([{ product: existing[0], price: agua.price }]);
    expect(m.add.length).toBe(MENU_TEMPLATE.length - 2);
    // sin "actualizar precios" solo completa los que estaban en 0
    expect(mergeCarta(existing, MENU_TEMPLATE, false).update).toEqual([]);
    expect(mergeCarta([p(agua.name, 0)], MENU_TEMPLATE, false).update.length).toBe(1);
  });
});
