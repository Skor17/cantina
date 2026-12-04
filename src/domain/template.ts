// Menú de ejemplo para una cantina nueva: los productos de la temporada anterior (precios a revisar).
// Ahorra cargar todo a mano; después se edita en Más › Menú.
import type { Product, Station } from './types';

type Row = [name: string, price: number];
interface Group {
  cat: string;
  station: Station;
  items: Row[];
}

const GROUPS: Group[] = [
  { cat: 'Papas', station: 'cocina', items: [['Papas cono', 4000], ['Papas bandeja común', 6000], ['Papas bandeja cheddar', 7000]] },
  { cat: 'Hamburguesas', station: 'cocina', items: [['Hamburguesa simple', 5000], ['Hamburguesa completa', 7000]] },
  {
    cat: 'Pizzas', station: 'cocina',
    items: [
      ['Pizza común', 9000], ['Pizza común (media)', 6000], ['Pizza especial', 11000], ['Pizza especial (media)', 7000],
      ['Pizza calabresa', 12000], ['Pizza calabresa (media)', 7000], ['Pizza provenzal', 11000], ['Pizza provenzal (media)', 7000],
      ['Pizza napolitana', 11000], ['Pizza napolitana (media)', 7000],
    ],
  },
  {
    cat: 'Sándwiches', station: 'cocina',
    items: [
      ['Mila de carne simple', 8000], ['Mila de carne completa', 10000], ['Mila de pollo simple', 8000], ['Mila de pollo completa', 10000],
      ['Sándwich de miga', 5000], ['Carlitos', 6000], ['Triples', 7000],
    ],
  },
  {
    cat: 'Tartas', station: 'cocina',
    items: [['Tarta J&Q', 11000], ['Tarta J&Q (media)', 7000], ['Tarta de verdura', 11000], ['Tarta de verdura (media)', 7000], ['Tarta de pollo', 12000], ['Tarta de pollo (media)', 8000]],
  },
  {
    cat: 'Empanadas', station: 'cocina',
    items: [
      ['Empanada de carne', 1500], ['Empanada de pollo', 1500], ['Empanadas de carne (½ docena)', 9000], ['Empanadas de pollo (½ docena)', 9000],
      ['Empanadas de carne (docena)', 18000], ['Empanadas de pollo (docena)', 18000],
    ],
  },
  { cat: 'Panchos', station: 'cocina', items: [['Pancho', 1500], ['Combo pancho + lata', 3000]] },
  { cat: 'Combos', station: 'cocina', items: [['Combo pizza común + tarta J&Q', 18000], ['Combo pizza especial + papas', 15000], ['Picada', 20000]] },
  { cat: 'Panadería', station: 'directo', items: [['Dona', 700], ['Torta frita', 500]] },
  {
    cat: 'Gaseosas', station: 'directo',
    items: [
      ['Pepsi 500 ml', 2000], ['Pepsi lata', 2000], ['Pepsi 1,5 L', 4000], ['7up 500 ml', 2000], ['7up lata', 2000], ['7up 1,5 L', 4000],
      ['Mirinda 1,5 L', 3500], ['H2O 1,5 L', 3500], ['Paso de los Toros 1,5 L', 4000],
    ],
  },
  {
    cat: 'Aguas y jugos', station: 'directo',
    items: [['Agua mineral 500 ml', 1500], ['Agua mineral 1,5 L', 2500], ['Aquafrut 1,5 L', 3500], ['Gatorade', 3000], ['Baggio 250 ml', 600]],
  },
  {
    cat: 'Cervezas', station: 'directo',
    items: [
      ['Quilmes 1 L', 4500], ['Quilmes negra 1 L', 4500], ['Budweiser 1 L', 5000], ['Budweiser lata', 2000], ['Brahma 1 L', 4500],
      ['Corona 330 ml', 3500], ['Stella 1 L', 6000], ['Stella lata', 3500],
    ],
  },
  {
    cat: 'Vinos y tragos', station: 'directo',
    items: [['Nanpe tinto', 4000], ['Alma Dada', 8000], ['Chacabuco blanco', 8000], ['Sidra', 9000], ['Jarra de fernet', 8000], ['Jarra de gancia', 6000], ['Jarra de hielo', 1000], ['Agua caliente', 500]],
  },
  {
    cat: 'Helados', station: 'directo',
    items: [['Palito de agua', 600], ['Bombón helado', 1500], ['Alfajor helado', 2000], ['Cono', 2500], ['Tacita', 2500], ['Juguito congelado', 300]],
  },
  { cat: 'Postres', station: 'directo', items: [['Tiramisú', 2000], ['Chocotorta', 2500]] },
];

export const MENU_TEMPLATE: Array<Omit<Product, 'id'>> = GROUPS.flatMap((g) =>
  g.items.map(([name, price]) => ({ name, price, cat: g.cat, station: g.station, stock: false, out: false, active: true })),
);
