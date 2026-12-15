// Tipos del negocio. Son los mismos que se guardan en Firestore (ver src/data/converters.ts).

/**
 * Permiso de cada persona (lo define Administración):
 * - equipo: mozo/a o cocina.
 * - coordinacion: recibe todos los pedidos, los manda a cocina y controla que se entreguen (no maneja plata).
 * - caja (Caja, una sola persona): maneja la plata: cobra, anota deudas, ingresos extra (pileta), cierre del día,
 *   stock y la carta.
 * - admin (Administración): todo, más el equipo y los ajustes.
 */
export type Role = 'equipo' | 'coordinacion' | 'caja' | 'admin';

/** Lo que hace cada uno en la jornada; se elige al entrar y se cambia cuando se rota. */
export type Puesto = 'mesas' | 'cocina' | 'coordinacion' | 'caja';

/** Dónde se prepara un producto: en cocina, o lo entrega quien lo vende (bebidas, helados). */
export type Station = 'cocina' | 'directo';
/**
 * Cómo se paga. "cuenta" = a cuenta (fiado): no entra plata, queda anotado a nombre de alguien con su
 * teléfono y se cobra después (ver Anotados). "mp" queda solo por los cobros viejos: hoy va como transferencia.
 */
export type PayMethod = 'efectivo' | 'transferencia' | 'mp' | 'cuenta';
export type OrderStatus = 'nuevo' | 'preparando' | 'listo' | 'entregado' | 'anulado';
/**
 * Cómo se vende:
 * - mesa: el mozo abre la mesa, le suma pedidos y al final la cobra.
 * - caja: venta directa en la caja (una botella de agua), se cobra en el momento.
 * - retirar: pedido a nombre de alguien (por WhatsApp o en persona) que se paga ahora o al retirarlo.
 */
export type Lugar = 'mesa' | 'caja' | 'retirar';

export interface Cantina {
  id: string;
  name: string;
  ownerUid: string;
  /** Meta de recaudación del viaje, en pesos (0 = sin meta). */
  goal: number;
  /** Alias o CVU para transferencias / Mercado Pago, se muestra al cobrar. */
  alias: string;
  /**
   * La cocina usa la pantalla de pedidos. Si no (no tienen celular/tablet ahí), los pedidos van directo
   * a la cuenta sin estados de cocina y el mozo le avisa a la cocina (puede mostrarle el pedido).
   */
  kitchenScreen: boolean;
  /** WhatsApp donde reciben pedidos (con código de país, solo números: 5491122334455). Vacío = sin pedidos online. */
  whatsapp: string;
  /**
   * Modo práctica: para aprender a usar la app. Lo que se carga mientras está prendido queda marcado y no
   * cuenta en ventas, caja ni reportes; al apagarlo desaparece de las pantallas.
   */
  practice: boolean;
  /**
   * Solo la caja cobra: los mozos piden la cuenta y la plata entra únicamente por la caja. Por defecto, sí
   * (así trabaja el Poli).
   */
  cobraCaja: boolean;
  /** Los pedidos con comida pasan por Coordinación, que los manda a cocina. */
  coordina: boolean;
  /**
   * Orden de las categorías en la carta (lo elige la caja en Más › Carta). Las que no están, van al final en el
   * orden de siempre (bebidas, después comida). Vacío = el orden de siempre.
   */
  catOrder?: string[];
  createdAt: number;
}

export interface Staff {
  id: string;
  name: string;
  role: Role;
  /** Letra de los pedidos de esta persona: "L" → L-1, L-2… (única dentro de la cantina). */
  letter: string;
  active: boolean;
}

export interface Product {
  id: string;
  name: string;
  /** Qué lleva (ej. lo que trae un combo). Se ve en la carta, en cocina y en el menú para clientes. */
  desc?: string;
  /** 0 = todavía sin precio: no se puede vender hasta que la caja lo cargue. */
  price: number;
  cat: string;
  station: Station;
  /** Se controla cuánto hay por día (Caja › Stock). */
  stock: boolean;
  /** Agotado a mano (cocina o caja avisan que no hay más). */
  out: boolean;
  /** false = dado de baja (no se borra, para no perder el historial). */
  active: boolean;
  /** Lugar dentro de su categoría (0 = primero). Sin esto, va al final, por nombre. */
  orden?: number;
}

export interface OrderItem {
  pid: string;
  name: string;
  /** Precio congelado al momento del pedido. */
  price: number;
  qty: number;
  cat: string;
  station: Station;
  note: string;
}

/**
 * Pedido (comanda). Una mesa abierta es el conjunto de pedidos de esa mesa que todavía no se
 * cobraron: se le pueden ir sumando pedidos y al final se cobra todo junto y se cierra.
 *
 * Cada estado es una marca de tiempo que se escribe una sola vez; el estado visible es el más
 * avanzado (ver orderStatus). Así dos personas tocando a la vez, o un cambio hecho sin señal que
 * llega tarde, nunca hacen "retroceder" un pedido.
 */
export interface Order {
  id: string;
  jornada: string;
  /** Código para cantar en voz alta: letra de quien lo tomó + número ("L-14"). */
  code: string;
  seq: number;
  lugar: Lugar;
  mesa: number | null;
  /** Nombre del cliente: obligatorio para retirar, opcional en la caja (para llamarlo cuando esté listo). */
  cliente: string | null;
  /** Envío a domicilio (solo encargues): dirección de entrega. */
  envio?: string;
  /** Teléfono del cliente (encargues con envío, para avisarle por WhatsApp). */
  tel?: string;
  note: string;
  items: OrderItem[];
  total: number;
  /** Pasa por la pantalla de cocina. Si no (solo bebidas, o la cocina no usa la app), nace entregado. */
  kitchen: boolean;
  /** staffId de quien tomó el pedido. */
  by: string;
  byName: string;
  sentAt: number;
  /** Coordinación lo mandó a cocina (solo si la cantina trabaja con coordinación). */
  coordAt?: number;
  prepAt?: number;
  readyAt?: number;
  deliveredAt?: number;
  /** staffId de quien marcó el pedido como entregado. */
  deliveredBy?: string;
  /** A quién se lo entregó: al mozo (para llevarlo), en la mesa, o al cliente (retirar / caja). */
  deliveredTo?: 'mozo' | 'mesa' | 'cliente';
  voidedAt?: number;
  voidReason?: string;
  voidedBy?: string;
  /** La cocina ya no tiene nada que hacer (entregado o anulado). */
  done: boolean;
  /** Cobrado y cerrado (o anulado). null = la mesa sigue abierta. */
  closedAt: number | null;
  closedBy?: string;
  /** El mozo pidió la cuenta: la caja la cobra. */
  billAt?: number;
  /** Cargado en modo práctica (no cuenta). */
  practice?: boolean;
}

export interface Payment {
  id: string;
  jornada: string;
  /** Pedidos que cubre este cobro (todos los de la mesa al cerrarla). */
  orderIds: string[];
  /** "Mesa 5", "Para retirar · Juan", "Venta en caja" (para los listados y la rendición). */
  label: string;
  lugar: Lugar;
  amount: number;
  method: PayMethod;
  /** Efectivo recibido (para calcular el vuelto). */
  received?: number;
  /** A cuenta: a nombre de quién queda la deuda y su teléfono. */
  deudor?: string;
  tel?: string;
  /** Cobro de una deuda: id del cobro "a cuenta" que se está pagando (no es una venta nueva). */
  deuda?: string;
  /** staffId de quien cobró: es quien tiene que rendir esa plata. */
  by: string;
  byName: string;
  at: number;
  voidedAt?: number;
  voidedBy?: string;
  /** Transferencia o MP que la caja ya vio acreditada en la cuenta. */
  verifiedAt?: number;
  verifiedBy?: string;
  /** Efectivo cobrado fuera de la caja (por un mozo): lo tiene que rendir a la caja. */
  aRendir?: boolean;
  /** La caja confirmó que recibió ese efectivo. */
  rendidoAt?: number;
  rendidoBy?: string;
  practice?: boolean;
}

/** Compra o gasto de la jornada (hielo, pan, gas…). Se descuenta para saber la ganancia real. */
export interface Gasto {
  id: string;
  jornada: string;
  concepto: string;
  monto: number;
  /** Se pagó con plata de la caja (se descuenta del efectivo que tiene que haber al cerrar). */
  deCaja: boolean;
  by: string;
  byName: string;
  at: number;
  voidedAt?: number;
  voidedBy?: string;
  practice?: boolean;
}

/** Cuánto hay disponible hoy de cada producto con stock controlado (productId → unidades). */
export interface StockDay {
  jornada: string;
  items: Record<string, number>;
  updatedAt: number;
}

/** "Falta hielo", "se acabó el pan": lo avisa cualquiera, la caja lo resuelve. */
export interface Faltante {
  id: string;
  text: string;
  by: string;
  byName: string;
  at: number;
  resolvedAt?: number;
  resolvedBy?: string;
}
