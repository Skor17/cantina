// La carta en un archivo de la compu: bajarla en Excel y leer un Excel (o texto) para subirla.
// Las dos librerías/recursos se cargan recién al usarlos. Para leer .xlsx no hace falta ninguna librería:
// es un zip con XML adentro y el navegador sabe descomprimirlo.
import { productComparator } from '../../domain/categories';
import { delimitedToText, rowsToText } from '../../domain/menu';
import type { Product } from '../../domain/types';

/** El Excel sale en el orden de la carta: moviendo filas y subiéndolo, se cambia el orden. */
export async function downloadCarta(products: Product[], cantinaName: string, order?: readonly string[]) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const head = ['Nombre', 'Precio', 'Categoría', 'Dónde (cocina o directo)', 'Descripción'].map((value) => ({ value, fontWeight: 'bold' as const }));
  const rows = [...products]
    .filter((p) => p.active)
    .sort(productComparator(order))
    .map((p) => [p.name, p.price, p.cat, p.station, p.desc ?? '']);
  const fecha = new Date().toISOString().slice(0, 10);
  const nombre = cantinaName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '') || 'cantina';
  await writeExcelFile([{ data: [head, ...rows], sheet: 'Carta', columns: [{ width: 34 }, { width: 10 }, { width: 22 }, { width: 24 }, { width: 50 }], stickyRowsCount: 1 }]).toFile(`carta-${nombre}-${fecha}.xlsx`);
}

/** Lee el archivo y lo devuelve como las líneas que acepta "Pegar lista". Tira Error con un mensaje para mostrar. */
export async function readCartaFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) return rowsToText(await readXlsxRows(await file.arrayBuffer()));
  if (name.endsWith('.xls')) throw new Error('Ese Excel es muy viejo (.xls). Abrilo en Excel y guardalo como .xlsx (o como .csv).');
  return delimitedToText(await file.text());
}

const NO_XLSX = 'No pude leer ese archivo. Tiene que ser un Excel (.xlsx) o un .csv.';

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no puede abrir Excel. Guardá el archivo como .csv y subilo.');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Los archivos de un zip (.xlsx) que pide `want`, descomprimidos. */
async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, string>> {
  const u8 = new Uint8Array(buf);
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65_557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(NO_XLSX);
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = new Map<string, string>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error(NO_XLSX);
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = u8.subarray(start, start + size);
    out.set(name, dec.decode(method === 0 ? raw : await inflate(raw)));
  }
  return out;
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const textOf = (el: Element) => Array.from(el.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('');
const colIndex = (ref: string) => [...ref.replace(/\d+/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** Las filas de la primera hoja de un .xlsx (texto o número en cada celda). */
async function readXlsxRows(buf: ArrayBuffer): Promise<unknown[][]> {
  const files = await unzip(buf, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = files.get('xl/workbook.xml');
  const rels = files.get('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const rid = xml(wb).getElementsByTagName('sheet')[0]?.getAttribute('r:id');
    const target = Array.from(xml(rels).getElementsByTagName('Relationship')).find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target');
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  }
  const sheet = files.get(sheetPath);
  if (!sheet) throw new Error(NO_XLSX);
  const shared = files.has('xl/sharedStrings.xml') ? Array.from(xml(files.get('xl/sharedStrings.xml')!).getElementsByTagName('si')).map(textOf) : [];
  return Array.from(xml(sheet).getElementsByTagName('row')).map((row) => {
    const cells: unknown[] = [];
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const value = type === 's' ? (shared[Number(v)] ?? '') : type === 'inlineStr' ? textOf(c) : type === 'str' || type === 'b' || type === 'e' ? v : v === '' ? '' : Number(v);
      cells[colIndex(c.getAttribute('r') ?? '') >= 0 ? colIndex(c.getAttribute('r') ?? '') : cells.length] = value;
    }
    return Array.from(cells, (x) => x ?? '');
  });
}
