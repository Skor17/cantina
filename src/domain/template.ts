// Carta de Grupo Uno · Cantina Poli 2026/27. Se carga al crear la cantina y se puede volver a aplicar desde
// Más › Carta › "Cargar carta Grupo Uno 2026/27" (agrega lo que falta y actualiza precios).
//
// De dónde salen los precios (actualizado 9/12/2026):
// - Comida, postres y helados: lo que se cobró la temporada pasada (planilla de ventas por producto), salvo
//   las bandejas de papas, que ya tienen el precio nuevo de los pizarrones ($6.500 y $8.000).
// - Bebidas: "Precio de venta sugerido 2026/27 (costo + 40 %)" del pedido de bebidas. Las que figuran en gris
//   (opcionales) quedan cargadas pero fuera de la carta: se activan con "Volver a poner" si se compran.
// - Precio 0 = todavía no hay precio (tostado, choclo, kiosco…): no se puede vender hasta que la caja lo cargue.
import { EXTRA_CAT } from './reports';
import type { Product, Station } from './types';

type Row = [name: string, price: number, desc?: string, active?: boolean];
interface Group {
  cat: string;
  station: Station;
  items: Row[];
}

export const COMBOS_CAT = 'Combos para llevar';

const GROUPS: Group[] = [
  {
    cat: 'Pizzas', station: 'cocina',
    items: [
      ['Pizza común', 9000, 'Salsa, queso y aceitunas'], ['Pizza común (media)', 6000, 'Salsa, queso y aceitunas'],
      ['Pizza especial', 11000, 'Salsa, queso, fiambre, morrón y aceitunas'], ['Pizza especial (media)', 7000, 'Salsa, queso, fiambre, morrón y aceitunas'],
      ['Pizza calabresa', 12000, 'Salsa, queso y milán'], ['Pizza calabresa (media)', 7000, 'Salsa, queso y milán'],
      ['Pizza provenzal', 11000, 'Salsa, queso y provenzal'], ['Pizza provenzal (media)', 7000, 'Salsa, queso y provenzal'],
      ['Pizza napolitana', 11000, 'Salsa, queso y tomate'], ['Pizza napolitana (media)', 7000, 'Salsa, queso y tomate'],
    ],
  },
  {
    cat: 'Tartas', station: 'cocina',
    items: [
      ['Tarta J&Q', 11000, 'Jamón y queso · entera'], ['Tarta J&Q (media)', 7000, 'Jamón y queso'],
      ['Tarta de verdura', 11000, 'Entera'], ['Tarta de verdura (media)', 7000],
      ['Tarta de pollo', 12000, 'Entera'], ['Tarta de pollo (media)', 8000],
    ],
  },
  {
    cat: 'Empanadas', station: 'cocina',
    items: [
      ['Empanada de carne', 1500, 'Carne salada'], ['Empanadas de carne (½ docena)', 9000, 'Carne salada'], ['Empanadas de carne (docena)', 18000, 'Carne salada'],
      ['Empanada de pollo', 1500], ['Empanadas de pollo (½ docena)', 9000], ['Empanadas de pollo (docena)', 18000],
      ['Empanada J&Q', 1500, 'Jamón y queso'], ['Empanadas J&Q (½ docena)', 9000, 'Jamón y queso'], ['Empanadas J&Q (docena)', 18000, 'Jamón y queso'],
      ['Empanada de verdura', 1500], ['Empanadas de verdura (½ docena)', 9000], ['Empanadas de verdura (docena)', 18000],
    ],
  },
  {
    cat: 'Sándwiches', station: 'cocina',
    items: [
      ['Mila de carne simple', 8000, 'Milanesa de carne y mayonesa'], ['Mila de carne completa', 10000, 'Milanesa de carne, lechuga, tomate, queso, fiambre y mayonesa'],
      ['Mila de pollo simple', 8000, 'Milanesa de pollo y mayonesa'], ['Mila de pollo completa', 10000, 'Milanesa de pollo, lechuga, tomate, queso, fiambre y mayonesa'],
      ['Sándwich de miga', 5000], ['Carlitos', 6000], ['Triples', 7000],
    ],
  },
  {
    cat: 'Hamburguesas', station: 'cocina',
    items: [['Hamburguesa simple', 6000, 'Hamburguesa y mayonesa'], ['Hamburguesa completa', 9000, 'Hamburguesa, lechuga, tomate, queso, fiambre y mayonesa']],
  },
  {
    cat: 'Papas fritas', station: 'cocina',
    items: [['Papas cono', 4000], ['Papas bandeja común', 6500], ['Papas bandeja con cheddar', 8000]],
  },
  {
    cat: 'Picada', station: 'cocina',
    items: [['Picada para 2', 20000, 'Milanesa de pollo o carne, papas fritas, queso, fiambre, aceitunas y 2 empanadas']],
  },
  { cat: 'Panchos', station: 'cocina', items: [['Pancho', 1500], ['Combo pancho + lata', 3000, 'Pancho y una gaseosa en lata']] },
  {
    cat: COMBOS_CAT, station: 'cocina',
    items: [
      ['Combo pizza común + tarta J&Q', 18000, '1 pizza común entera + 1 tarta de jamón y queso entera'],
      ['Combo pizza especial + papas', 15000, '1 pizza especial + 1 bandeja de papas común'],
    ],
  },
  {
    cat: 'Todas las tardes', station: 'directo',
    items: [['Torta frita', 500], ['Dona', 700], ['Tostado', 0], ['Choclo', 0]],
  },
  {
    cat: 'Postres', station: 'directo',
    items: [['Ensalada de frutas 250 ml', 2000], ['Ensalada de frutas 500 ml', 0], ['Tiramisú', 2000], ['Chocotorta', 2500]],
  },
  {
    cat: 'Helados', station: 'directo',
    items: [['Palito de agua', 600], ['Bombón helado', 1500], ['Alfajor helado', 2000], ['Cono helado', 2500], ['Tacita', 2500], ['Juguito congelado', 300]],
  },
  { cat: 'Kiosco', station: 'directo', items: [['Girasoles', 500]] },
  {
    cat: 'Aguas y jugos', station: 'directo',
    items: [
      ['Agua mineral 500 ml', 1900], ['Agua mineral 1,5 L', 2400], ['Agua saborizada 1,5 L', 3500, 'Aquafrut'],
      ['Jugo Citric 200 ml', 1100, 'Manzana, multifruta o naranja'], ['Batido', 5000, 'Banana'], ['Gatorade 500 ml', 3000, 'Cool blue, frutos tropicales, manzana o naranja'],
    ],
  },
  {
    cat: 'Gaseosas', station: 'directo',
    items: [
      ['Pepsi lata', 1700], ['Pepsi 500 ml', 2000], ['Pepsi 1,5 L', 4800],
      ['7up lata', 1700], ['7up 500 ml', 2000], ['7up 1,5 L', 4800],
      ['Mirinda 1,5 L', 3200], ['H2O pomelo 1,5 L', 4200], ['H2O manzana 1,5 L', 4200], ['Paso de los Toros 1,5 L', 4800],
      ['Dr Lemon lata', 2800, undefined, false], ['Speed 250 ml', 2000, undefined, false], ['Red Bull 250 ml', 3900, undefined, false],
    ],
  },
  {
    cat: 'Cervezas', station: 'directo',
    items: [
      ['Quilmes 1 L', 4500], ['Quilmes Stout 1 L', 4500, 'Negra'], ['Budweiser 1 L', 4200], ['Budweiser lata', 2600, '473 ml'],
      ['Stella Artois 1 L', 6900], ['Corona 330 ml', 4300],
      ['Quilmes 1890 1 L', 3700, undefined, false], ['Quilmes Bajo Cero 1 L', 3800, undefined, false], ['Brahma 1 L', 4500, undefined, false],
      ['Andes Origen rubia 1 L', 5600, undefined, false], ['Quilmes 0% lata', 2100, 'Sin alcohol', false],
    ],
  },
  {
    cat: 'Vinos y sidras', station: 'directo',
    items: [
      ['Nampe malbec', 4100], ['Chacabuco sauvignon blanc', 4800], ['Dada N°1', 7100], ['Sidra La Farruca', 2600],
      ['Alma Mora malbec', 7500, undefined, false], ['Nampe cabernet', 4100, undefined, false],
      ['Sidra Dada', 8100, undefined, false], ['Sidra Cosecha Privada', 2400, undefined, false], ['Sidra Luna Negra', 11600, undefined, false],
    ],
  },
  {
    cat: 'Tragos', station: 'directo',
    items: [
      ['Jarra de fernet', 10000], ['Jarra de gancia', 8000],
      ['Campari', 13800, undefined, false], ['Cynar', 11500, undefined, false], ['Gin Gordon’s', 15200, undefined, false], ['Smirnoff citrus', 8700, undefined, false],
    ],
  },
  { cat: 'Varios', station: 'directo', items: [['Jarra de hielo', 1000], ['Agua caliente', 500, 'Para el mate']] },
];

export const MENU_TEMPLATE: Array<Omit<Product, 'id'>> = GROUPS.flatMap((g) =>
  g.items.map(([name, price, desc, active]) => ({
    name,
    price,
    ...(desc ? { desc } : {}),
    cat: g.cat,
    station: g.station,
    stock: false,
    out: false,
    active: active !== false,
  })),
);

/** Conceptos rápidos para "Ingreso extra" (no son de la carta). */
export const EXTRA_CONCEPTS = ['Pileta', 'Entradas pileta', 'Alquiler', 'Donación', 'Rifa'];
export { EXTRA_CAT };
