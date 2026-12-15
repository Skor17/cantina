import { describe, expect, it } from 'vitest';
import { adjustPrice, applyListOrder, changesOrder, delimitedToText, describeChange, isVisibleChange, menuAsText, orderFromList, rowsToText, mergeCarta, mergeList, parseProductLines, parseProductList, priceChanges } from './menu';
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

describe('editar la carta como texto', () => {
  it('copiar y pegar conserva la descripción y limpia separadores', () => {
    const menu = [{ ...p('Combo; raro', 100, 'Combos'), desc: 'Pizza;\n+ empanadas\tx' }];
    const text = menuAsText(menu);
    expect(text.split('\n')).toHaveLength(1);
    const [l] = parseProductLines(text);
    expect(l!.product.name).toBe('Combo raro');
    expect(l!.product.desc).toBe('Pizza + empanadas x');
    expect(l!.given).toEqual({ cat: true, station: true, desc: true });
  });

  it('recuerda qué columnas vinieron y acepta tabs de Excel', () => {
    const [a, b] = parseProductLines('Dona\t800\nTorta\t500\tPanadería\t\tCaliente');
    expect(a!.given).toEqual({ cat: false, station: false, desc: false });
    expect(b!.given).toEqual({ cat: true, station: false, desc: true });
    expect(b!.product.desc).toBe('Caliente');
  });

  it('ignora el renglón de encabezado', () => {
    expect(parseProductList('Nombre;Precio;Categoría;Dónde (cocina o directo);Descripción\nDona;700;Tardes;cocina;')).toHaveLength(1);
  });

  it('lo copiado de Excel (separado por tabs, con encabezado) se lee entero', () => {
    const excel = 'Nombre\tPrecio\tCategoría\tDónde\tDescripción\r\nPizza común\t9000\tPizzas\tcocina\tSalsa, queso y aceitunas\r\nTostado\t0\tTodas las tardes\tcocina\t\r\n';
    const lines = parseProductLines(excel);
    expect(lines.map((l) => [l.product.name, l.product.price, l.product.cat, l.product.station, l.product.desc])).toEqual([
      ['Pizza común', 9000, 'Pizzas', 'cocina', 'Salsa, queso y aceitunas'],
      ['Tostado', 0, 'Todas las tardes', 'cocina', undefined],
    ]);
  });

  it('cambia solo lo que vino escrito y es distinto; agrega lo nuevo', () => {
    const dona: Product = { ...p('Dona', 700, 'Todas las tardes', 'directo'), desc: 'vieja' };
    const torta = p('Torta frita', 500, 'Todas las tardes', 'directo');
    const m = mergeList(
      [dona, torta],
      parseProductLines('dona;800;;cocina;Con dulce de leche\nTorta frita;500\nHelado;900;Helados'),
    );
    expect(m.add.map((x) => x.name)).toEqual(['Helado']);
    expect(m.change).toEqual([{ product: dona, data: { price: 800, station: 'cocina', desc: 'Con dulce de leche' } }]);
    expect(describeChange(m.change[0]!, (n) => `$${n}`)).toBe('$700 → $800 · pasa a cocina · descripción nueva');
  });

  it('la categoría solo cambia si vino escrita', () => {
    const d = p('Dona', 700, 'A');
    expect(mergeList([d], parseProductLines('Dona;700;B')).change[0]!.data).toEqual({ cat: 'B' });
    expect(mergeList([d], parseProductLines('Dona;700')).change).toEqual([]);
  });

  it('Todas las tardes pasa por cocina', () => {
    expect(MENU_TEMPLATE.filter((x) => x.cat === 'Todas las tardes').every((x) => x.station === 'cocina')).toBe(true);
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

describe('carta desde una planilla', () => {
  it('las filas de Excel se leen igual que la lista pegada, salteando los títulos', () => {
    const text = rowsToText([
      ['Nombre', 'Precio', 'Categoría', 'Dónde', 'Descripción'],
      ['Pizza común', 9500, 'Pizzas', 'cocina', ''],
      ['Pepsi; lata', 1800.4, 'Gaseosas', 'directo'],
      [],
      ['Combo', '$ 12.000', 'Combos', 'cocina', 'Pizza + gaseosa'],
    ]);
    const lines = parseProductLines(text);
    expect(lines.map((l) => [l.product.name, l.product.price, l.product.cat, l.product.station])).toEqual([
      ['Pizza común', 9500, 'Pizzas', 'cocina'],
      ['Pepsi lata', 1800, 'Gaseosas', 'directo'],
      ['Combo', 12000, 'Combos', 'cocina'],
    ]);
    expect(lines[2]!.product.desc).toBe('Pizza + gaseosa');
    expect(lines[0]!.given).toEqual({ cat: true, station: true, desc: false });
  });

  it('bajar y volver a subir no cambia nada', () => {
    const products = [p('Pizza común', 9500, 'Pizzas'), p('Pepsi lata', 1800, 'Gaseosas', 'directo')];
    const back = parseProductLines(rowsToText(menuAsText(products).split('\n').map((l) => l.split(';'))));
    const m = mergeList(products, back);
    expect(m.add).toEqual([]);
    expect(m.change).toEqual([]);
  });

  it('un csv con comas se convierte a punto y coma', () => {
    expect(delimitedToText('Nombre,Precio\n"Pizza, común",9500')).toBe('Nombre;Precio\nPizza, común;9500');
    expect(delimitedToText('A;1,5')).toBe('A;1,5');
  });
});

describe('ordenar la carta con un archivo (bajar el Excel, mover filas, subirlo)', () => {
  const carta = [p('Pepsi', 1800, 'Gaseosas', 'directo'), p('Agua', 1500, 'Gaseosas', 'directo'), p('Pizza', 9000, 'Pizzas'), p('Combo 1', 12000, 'Combos')];

  it('la carta entera: las categorías y los productos quedan en el orden de los renglones', () => {
    const lines = parseProductLines(['Combo 1;12000;Combos', 'Combo 2;15000;Combos', 'Pizza;9000;Pizzas', 'Agua;1500;Gaseosas', 'Pepsi;1800;Gaseosas'].join('\n'));
    const order = orderFromList(carta, lines, ['Helados'])!;
    expect(order.cats).toEqual(['Combos', 'Pizzas', 'Gaseosas', 'Helados']);
    expect([...order.orden.entries()]).toEqual([['combo 1', 0], ['combo 2', 1], ['pizza', 0], ['agua', 0], ['pepsi', 1]]);
    const m = applyListOrder(mergeList(carta, lines), carta, order);
    expect(m.add).toEqual([expect.objectContaining({ name: 'Combo 2', orden: 1 })]);
    // nada más cambia de lugar: no se ve como "cambio" en la lista, pero se guarda
    expect(m.change.filter(isVisibleChange)).toEqual([]);
    expect(m.change.map((c) => [c.product.name, c.data.orden])).toEqual([['Pepsi', 1], ['Agua', 0], ['Pizza', 0], ['Combo 1', 0]]);
  });

  it('una lista con algunos precios (no trae todas las categorías) no cambia el orden', () => {
    expect(orderFromList(carta, parseProductLines('Pepsi;2000;Gaseosas\nAgua;1600;Gaseosas'))).toBeNull();
  });

  it('sin la columna Categoría, cada producto sigue en la suya', () => {
    const order = orderFromList(carta, parseProductLines('Pizza;9000\nCombo 1;12000\nPepsi;1800\nAgua;1500'))!;
    expect(order.cats).toEqual(['Pizzas', 'Combos', 'Gaseosas']);
  });

  it('subir el mismo archivo que se bajó no cambia nada; mover filas sí', () => {
    const lines = parseProductLines(menuAsText(carta));
    const order = orderFromList(carta, lines)!;
    expect(changesOrder(carta, undefined, order, applyListOrder(mergeList(carta, lines), carta, order))).toBe(false);
    const movida = parseProductLines(['Pizza;9000;Pizzas', ...menuAsText(carta).split(String.fromCharCode(10)).filter((l) => !l.startsWith('Pizza'))].join(String.fromCharCode(10)));
    const order2 = orderFromList(carta, movida)!;
    expect(changesOrder(carta, undefined, order2, applyListOrder(mergeList(carta, movida), carta, order2))).toBe(true);
  });

  it('copiar la carta respeta el orden elegido', () => {
    expect(menuAsText(carta, ['Pizzas'])).toMatch(/^Pizza;/);
  });
});
