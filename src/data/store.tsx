// Datos en vivo de la cantina. Cada lista se escucha con onSnapshot: con señal llegan los cambios de
// todos los celulares; sin señal se sigue leyendo de la caché del celular (incluidos los cambios propios
// que todavía no subieron, marcados en `pendingIds`).
//
// Para gastar pocas lecturas del plan gratis de Firebase, cada puesto escucha solo lo que usa: cocina,
// los pedidos pendientes de cocina (y toda la jornada si puede cobrar en la Cantina); mozos y caja, los pedidos y cobros de la jornada; la caja, los gastos.
//
// Modo práctica: mientras está prendido se ve solo lo cargado como práctica; apagado, solo lo real.
import {
  collection, doc, getDocFromServer, onSnapshot, query, where, type DocumentData, type QueryConstraint, type QuerySnapshot,
} from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { jornadaKey } from '../domain/jornada';
import { canCharge } from '../domain/orders';
import { debtsFrom, type Debt } from '../domain/payments';
import { remainingMap } from '../domain/stock';
import { openTabs, type Tab } from '../domain/tabs';
import type { Cantina, Faltante, Gasto, Order, Payment, Product, Puesto, Staff, StockDay } from '../domain/types';
import { now } from '../lib/clock';
import { debtQueries, logEvent } from './actions';
import { toCantina, toFaltante, toGasto, toOrder, toPayment, toProduct, toStaff, toStockDay } from './converters';
import { auth, db } from './firebase';
import type { Session } from './session';

export interface SyncState {
  /** Conectado con el servidor (los cambios de otros llegan y los propios suben). */
  connected: boolean;
  /** Cambios hechos en este celular que todavía no llegaron al servidor. */
  pending: number;
  /** Ya llegaron los primeros datos (de la caché o del servidor). */
  loaded: boolean;
}

export interface CantinaState {
  session: Session;
  puesto: Puesto;
  me: Staff | null;
  cantina: Cantina | null;
  staff: Staff[];
  products: Product[];
  productsById: Record<string, Product>;
  orders: Order[];
  payments: Payment[];
  /** Gastos de la jornada (solo en el puesto de caja). */
  gastos: Gasto[];
  stockDay: StockDay | null;
  faltantes: Faltante[];
  /** Mesas abiertas (cuentas sin cobrar). Vacío en el puesto de cocina sin permiso de cobrar (no las escucha). */
  tabs: Tab[];
  /**
   * Encargues (para retirar) de jornadas anteriores que todavía no se cobraron: siguen en la lista hasta que
   * los retiran. Solo en caja, coordinación y cocina con permiso de cobrar (Cantina).
   */
  olderPickups: Order[];
  /** Anotados: deudas "a cuenta" de todas las jornadas (solo en el puesto de caja). */
  debts: Debt[];
  /** Lo que queda de cada producto con stock cargado hoy. */
  stockLeft: Map<string, { remaining: number; low: boolean }>;
  /** Agotado a mano o porque se terminó el stock del día. */
  isOut: (p: Product) => boolean;
  pendingIds: ReadonlySet<string>;
  jornada: string;
  sync: SyncState;
}

const Ctx = createContext<CantinaState | null>(null);

export function useCantina(): CantinaState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCantina fuera de CantinaProvider');
  return v;
}

/** Re-renderiza cada `ms` (para los "hace 5 min" y las demoras). */
export function useNow(ms = 30_000): number {
  const [t, setT] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setT(now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

interface ListState<T> {
  items: T[];
  pending: string[];
  fromCache: boolean;
  loaded: boolean;
}
const emptyList = <T,>(): ListState<T> => ({ items: [], pending: [], fromCache: true, loaded: false });
const loadedEmpty = <T,>(): ListState<T> => ({ items: [], pending: [], fromCache: false, loaded: true });

function fromSnapshot<T>(snap: QuerySnapshot<DocumentData>, convert: (id: string, d: DocumentData) => T | null): ListState<T> {
  const items: T[] = [];
  const pending: string[] = [];
  for (const d of snap.docs) {
    const v = convert(d.id, d.data());
    if (v) items.push(v);
    if (d.metadata.hasPendingWrites) pending.push(d.id);
  }
  return { items, pending, fromCache: snap.metadata.fromCache, loaded: true };
}

const isPermissionError = (err: unknown) => (err as { code?: string } | null)?.code === 'permission-denied';

export function CantinaProvider({ session, puesto, onRevoked, children }: { session: Session; puesto: Puesto; onRevoked: () => void; children: ReactNode }) {
  const { cid } = session;
  const [jornada, setJornada] = useState(() => jornadaKey(now()));
  const [cantina, setCantina] = useState<Cantina | null>(null);
  const [staff, setStaff] = useState<ListState<Staff>>(emptyList);
  const [products, setProducts] = useState<ListState<Product>>(emptyList);
  const [orders, setOrders] = useState<ListState<Order>>(emptyList);
  const [payments, setPayments] = useState<ListState<Payment>>(emptyList);
  const [faltantes, setFaltantes] = useState<ListState<Faltante>>(emptyList);
  const [gastos, setGastos] = useState<ListState<Gasto>>(emptyList);
  const [older, setOlder] = useState<ListState<Order>>(emptyList);
  const [cuentas, setCuentas] = useState<ListState<Payment>>(emptyList);
  const [cobrosDeuda, setCobrosDeuda] = useState<ListState<Payment>>(emptyList);
  const [stockDay, setStockDay] = useState<StockDay | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const revokedRef = useRef(onRevoked);
  revokedRef.current = onRevoked;

  // la jornada cambia a las 6 AM: se vuelve a suscribir sola, sin recargar
  useEffect(() => {
    const id = setInterval(() => setJornada(jornadaKey(now())), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  const opts = { includeMetadataChanges: true };
  // Un "permiso denegado" no siempre es que le quitaron el acceso (por ejemplo, le cambiaron el permiso de caja a
  // equipo y falló la lista de gastos): se confirma con el servidor antes de sacarla.
  const checking = useRef(false);
  const confirmRevoked = async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const uid = auth.currentUser?.uid;
      const member = uid ? await getDocFromServer(doc(db, 'cantinas', cid, 'members', uid)) : null;
      const staffId: unknown = member?.exists() ? member.data().staffId : null;
      const person = typeof staffId === 'string' ? await getDocFromServer(doc(db, 'cantinas', cid, 'staff', staffId)) : null;
      if (!person?.exists() || person.data().active !== true) revokedRef.current();
    } catch (e) {
      if (isPermissionError(e)) revokedRef.current(); // ni siquiera puede leer su propia membresía
    } finally {
      checking.current = false;
    }
  };
  const onError = (err: unknown) => {
    console.error(err);
    if (isPermissionError(err)) void confirmRevoked();
  };
  const base = (name: string) => collection(db, 'cantinas', cid, name);
  // el puesto de cocina escucha solo lo pendiente de cocina, salvo quien puede cobrar: tiene la solapa Cantina
  const myRole = staff.items.find((s) => s.id === session.staffId)?.role;
  const soloCocina = puesto === 'cocina' && !(myRole && canCharge(myRole, cantina));

  useEffect(() => {
    const unsubs = [
      onSnapshot(doc(db, 'cantinas', cid), opts, (s) => setCantina(toCantina(s.id, s.data())), onError),
      onSnapshot(base('staff'), opts, (s) => setStaff(fromSnapshot(s, toStaff)), onError),
      onSnapshot(base('products'), opts, (s) => setProducts(fromSnapshot(s, toProduct)), onError),
      onSnapshot(query(base('faltantes'), where('resolvedAt', '==', null)), opts, (s) => setFaltantes(fromSnapshot(s, toFaltante)), onError),
    ];
    return () => unsubs.forEach((u) => u());
  }, [cid]);

  useEffect(() => {
    const stockRef = doc(db, 'cantinas', cid, 'stock', jornada);
    const unsub = onSnapshot(stockRef, opts, (s) => setStockDay(toStockDay(jornada, s.data())), onError);
    return unsub;
  }, [cid, jornada]);

  useEffect(() => {
    // cocina: solo lo que falta preparar o entregar (si además puede cobrar, para vender en la Cantina,
    // toda la jornada); el resto: toda la jornada (mesas, cobros, stock)
    const orderFilters: QueryConstraint[] = [where('jornada', '==', jornada)];
    if (soloCocina) orderFilters.push(where('done', '==', false));
    const unsubs = [onSnapshot(query(base('orders'), ...orderFilters), opts, (s) => setOrders(fromSnapshot(s, toOrder)), onError)];
    if (soloCocina) setPayments(loadedEmpty());
    else unsubs.push(onSnapshot(query(base('payments'), where('jornada', '==', jornada)), opts, (s) => setPayments(fromSnapshot(s, toPayment)), onError));
    if (puesto === 'caja') unsubs.push(onSnapshot(query(base('gastos'), where('jornada', '==', jornada)), opts, (s) => setGastos(fromSnapshot(s, toGasto)), onError));
    else setGastos(loadedEmpty());
    return () => unsubs.forEach((u) => u());
  }, [cid, jornada, puesto, soloCocina]);

  // encargues sin cobrar de otros días (caja y coordinación) y anotados (caja)
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    if (puesto === 'caja' || puesto === 'coordinacion' || (puesto === 'cocina' && !soloCocina)) {
      const q = query(base('orders'), where('lugar', '==', 'retirar'), where('closedAt', '==', null));
      unsubs.push(onSnapshot(q, opts, (s) => setOlder(fromSnapshot(s, toOrder)), onError));
    } else setOlder(loadedEmpty());
    if (puesto === 'caja') {
      const [qCuentas, qCobros] = debtQueries(cid);
      unsubs.push(onSnapshot(qCuentas, opts, (s) => setCuentas(fromSnapshot(s, toPayment)), onError));
      unsubs.push(onSnapshot(qCobros, opts, (s) => setCobrosDeuda(fromSnapshot(s, toPayment)), onError));
    } else {
      setCuentas(loadedEmpty());
      setCobrosDeuda(loadedEmpty());
    }
    return () => unsubs.forEach((u) => u());
  }, [cid, puesto, soloCocina]);

  const pendingIds = useMemo(
    () =>
      new Set([
        ...staff.pending, ...products.pending, ...orders.pending, ...payments.pending, ...faltantes.pending, ...gastos.pending, ...cuentas.pending,
        ...cobrosDeuda.pending,
      ]),
    [staff.pending, products.pending, orders.pending, payments.pending, faltantes.pending, gastos.pending, cuentas.pending, cobrosDeuda.pending],
  );

  // "sin conexión" recién después de 3 segundos sin servidor, para no parpadear con cortes mínimos
  const serverOk = online && orders.loaded && !orders.fromCache;
  const [connected, setConnected] = useState(serverOk);
  useEffect(() => {
    if (serverOk) {
      setConnected(true);
      return;
    }
    const t = setTimeout(() => setConnected(false), 3000);
    return () => clearTimeout(t);
  }, [serverOk]);

  const me = staff.items.find((s) => s.id === session.staffId) ?? null;
  useConnectivityLog(cid, session.staffId, connected, pendingIds.size);

  const value = useMemo<CantinaState>(() => {
    const productsById = Object.fromEntries(products.items.map((p) => [p.id, p]));
    // modo práctica: se ve solo lo de práctica; si no, solo lo real
    const practice = cantina?.practice === true;
    const visible = <T extends { practice?: boolean }>(list: T[]) => list.filter((x) => (x.practice === true) === practice);
    const ordersV = visible(orders.items);
    const paymentsV = visible(payments.items);
    const stockLeft = soloCocina ? new Map() : remainingMap(products.items, stockDay, ordersV);
    const isOut = (p: Product) => p.out || (stockLeft.get(p.id)?.remaining ?? 1) <= 0;
    const olderPickups = visible(older.items).filter((o) => o.jornada !== jornada && !o.voidedAt);
    // los cobros de la deuda pueden estar en las dos listas (un cobro "a cuenta" de hoy también está en payments)
    const debtPays = new Map<string, Payment>();
    for (const p of [...visible(cuentas.items), ...visible(cobrosDeuda.items)]) debtPays.set(p.id, p);
    return {
      session,
      puesto,
      me,
      cantina,
      staff: staff.items,
      products: products.items,
      productsById,
      orders: ordersV,
      payments: paymentsV,
      gastos: visible(gastos.items),
      stockDay,
      faltantes: faltantes.items,
      tabs: soloCocina ? [] : openTabs([...ordersV, ...olderPickups], paymentsV),
      olderPickups,
      debts: puesto === 'caja' ? debtsFrom([...debtPays.values()]) : [],
      stockLeft,
      isOut,
      pendingIds,
      jornada,
      sync: { connected, pending: pendingIds.size, loaded: orders.loaded && products.loaded && staff.loaded },
    };
  }, [session, puesto, me, cantina, staff, products, orders, payments, gastos.items, older.items, cuentas.items, cobrosDeuda.items, stockDay, faltantes.items, pendingIds, jornada, connected, soloCocina]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Registra cada corte de conexión (cuánto duró y cuántos cambios quedaron pendientes). */
function useConnectivityLog(cid: string, staffId: string, connected: boolean, pending: number) {
  const since = useRef<number | null>(null);
  const maxPending = useRef(0);
  useEffect(() => {
    if (!connected) {
      since.current ??= now();
      maxPending.current = Math.max(maxPending.current, pending);
      return;
    }
    if (since.current !== null) {
      const ms = now() - since.current;
      if (ms > 5000) logEvent(cid, staffId, 'offline', { ms, pending: maxPending.current });
      since.current = null;
      maxPending.current = 0;
    }
  }, [cid, staffId, connected, pending]);

  // errores inesperados (máximo 5 por sesión, para no llenar la base)
  useEffect(() => {
    let count = 0;
    const report = (detail: string) => {
      if (count++ < 5) logEvent(cid, staffId, 'error', { detail });
    };
    const onError = (e: ErrorEvent) => report(`${e.message} @ ${e.filename}:${e.lineno}`);
    const onRejection = (e: PromiseRejectionEvent) => report(String((e.reason as Error)?.stack ?? e.reason));
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [cid, staffId]);
}
