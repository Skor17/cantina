// Excel de una jornada o de un período (semana, mes, temporada): resumen, por día, productos y
// rendición por persona; para una jornada, además el detalle de cada pedido y cada cobro.
// La librería se carga recién al tocar el botón (no pesa en el arranque de la app).
import { formatJornada, hhmm } from '../../domain/jornada';
import { STATUS_LABEL, lugarLabel, orderStatus } from '../../domain/orders';
import { METHOD_LABEL, paidByOrder } from '../../domain/payments';
import { aggregate, controlDiff, type DaySummary } from '../../domain/reports';
import type { Gasto, Order, Payment } from '../../domain/types';
import type { SheetData } from 'write-excel-file/browser';

interface SheetSpec {
  data: SheetData;
  sheet: string;
  columns: Array<{ width: number }>;
  stickyRowsCount?: number;
}

export async function downloadExcel(input: {
  cantinaName: string;
  title: string;
  fileTag: string;
  days: DaySummary[];
  orders?: Order[];
  payments?: Payment[];
  gastos?: Gasto[];
}) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const { cantinaName, title, fileTag, days, orders, payments, gastos } = input;
  const r = aggregate(days);
  const head = (...cols: string[]) => cols.map((value) => ({ value, fontWeight: 'bold' as const }));
  const widths = (...w: number[]) => w.map((width) => ({ width }));

  const resumen = [
    head('Concepto', 'Valor'),
    ['Cantina', cantinaName],
    ['Período', title],
    ['Jornadas', r.dias.length],
    ['Cuentas cobradas (mesas, caja y para retirar)', r.cuentas],
    ['Pedidos', r.pedidos],
    ['Pedidos anulados', r.anulados],
    ['Total vendido ($)', r.vendido],
    ['Total cobrado ($)', r.cobrado],
    ['  de eso, cobros de deudas ($)', r.cobrosDeuda],
    ['Anotado a cuenta ($)', r.porMedio.cuenta],
    ['Pileta y otros ingresos ($)', r.extras],
    ...(r.otrosDias > 0 ? [['  de eso, de encargues de otros días ($)', r.otrosDias]] : []),
    ['Control: vendido − (cobrado − deudas + a cuenta − encargues de otros días + sin cobrar) ($)', controlDiff(r)],
    ['Gastos ($)', r.gastos],
    ['Ganancia: cobrado − gastos ($)', r.ganancia],
    ['Falta cobrar ($)', r.porCobrar],
    ['Promedio por cuenta ($)', r.ticketPromedio],
    ['Efectivo ($)', r.porMedio.efectivo],
    ['Transferencia ($)', r.porMedio.transferencia],
    ...(r.porMedio.mp ? [['Mercado Pago ($)', r.porMedio.mp]] : []),
    ['Vendido en mesas ($)', r.porLugar.mesa],
    ['Venta directa en caja ($)', r.porLugar.caja],
    ['Pedidos para retirar ($)', r.porLugar.retirar],
  ];
  const porDia = [
    head('Jornada', 'Pedidos', 'Vendido ($)', 'Cobrado ($)', 'Ganancia ($)'),
    ...r.dias.map((d) => [formatJornada(d.jornada), d.pedidos, d.vendido, d.cobrado, d.ganancia]),
  ];
  const productos = [head('Producto', 'Unidades', 'Total ($)'), ...r.porProducto.map((p) => [p.name, p.qty, p.total])];
  const personas = [
    head('Persona', 'Pedidos tomados', 'Vendido ($)', 'Cobró efectivo ($)', 'Cobró transferencia ($)', 'Cobró MP ($)', 'Anotó a cuenta ($)'),
    ...r.porPersona.map((p) => [p.name, p.pedidos, p.vendido, p.efectivo, p.transferencia, p.mp, p.cuenta]),
  ];
  const mesas = [head('Mesa', 'Pedidos', 'Vendido ($)'), ...r.porMesa.map((m) => [m.mesa, m.pedidos, m.total])];

  const sheets: SheetSpec[] = [
    { data: resumen, sheet: 'Resumen', columns: widths(32, 24) },
    { data: porDia, sheet: 'Por día', columns: widths(14, 10, 14, 14, 14), stickyRowsCount: 1 },
    { data: productos, sheet: 'Productos', columns: widths(32, 10, 14), stickyRowsCount: 1 },
    { data: personas, sheet: 'Rendición', columns: widths(20, 16, 14, 18, 22, 14, 16), stickyRowsCount: 1 },
    { data: mesas, sheet: 'Por mesa', columns: widths(8, 10, 14), stickyRowsCount: 1 },
  ];

  if (orders && payments) {
    const paid = paidByOrder(orders, payments);
    sheets.push({
      data: [
        head('Código', 'Hora', 'Tomó', 'Lugar', 'Detalle', 'Notas', 'Total ($)', 'Cobrado ($)', 'Estado'),
        ...[...orders]
          .sort((a, b) => a.sentAt - b.sentAt)
          .map((o) => [
            o.code, hhmm(o.sentAt), o.byName, lugarLabel(o),
            o.items.map((i) => `${i.qty}× ${i.name}${i.note ? ` (${i.note})` : ''}`).join(', '),
            [o.note, o.voidReason ? `Anulado: ${o.voidReason}` : ''].filter(Boolean).join(' · '),
            o.total, paid.get(o.id) ?? 0, STATUS_LABEL[orderStatus(o)],
          ]),
      ],
      sheet: 'Pedidos',
      columns: widths(8, 7, 14, 22, 50, 28, 10, 12, 14),
      stickyRowsCount: 1,
    });
    sheets.push({
      data: [
        head('Hora', 'Cuenta', 'Cobró', 'Medio', 'Monto ($)', 'Recibido ($)', 'Verificado', 'Anulado', 'Deudor', 'Teléfono'),
        ...[...payments]
          .sort((a, b) => a.at - b.at)
          .map((p) => [
            hhmm(p.at), p.label, p.byName, METHOD_LABEL[p.method], p.amount, p.received ?? null,
            p.method === 'transferencia' || p.method === 'mp' ? (p.verifiedAt ? 'Sí' : 'No') : '',
            p.voidedAt ? 'Sí' : '', p.deudor ?? '', p.tel ?? '',
          ]),
      ],
      sheet: 'Cobros',
      columns: widths(7, 22, 14, 15, 11, 12, 10, 8, 20, 14),
      stickyRowsCount: 1,
    });
  }
  if (gastos?.length) {
    sheets.push({
      data: [
        head('Hora', 'Concepto', 'Monto ($)', 'Pagado con la caja', 'Anotó', 'Anulado'),
        ...gastos.map((g) => [hhmm(g.at), g.concepto, g.monto, g.deCaja ? 'Sí' : 'No', g.byName, g.voidedAt ? 'Sí' : '']),
      ],
      sheet: 'Gastos',
      columns: widths(7, 30, 11, 18, 14, 8),
      stickyRowsCount: 1,
    });
  }

  await writeExcelFile(sheets).toFile(`ventas_${cantinaName.replace(/[^\w]+/g, '_')}_${fileTag}.xlsx`);
}
