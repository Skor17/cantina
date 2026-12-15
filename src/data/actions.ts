// Escrituras en Firestore. Las del trabajo diario (pedidos, estados, cobros, agotados) NO esperan al
// servidor: se aplican al instante en el celular y Firestore las sube cuando hay señal. Si el servidor
// las rechaza (reglas), se revierten solas y se avisa. Solo crear la cantina y unirse necesitan señal.
import {
  GoogleAuthProvider, browserPopupRedirectResolver, getRedirectResult, signInAnonymously, signInWithPopup, signInWithRedirect, signOut, type User,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence, collection, deleteDoc, doc, getDoc, getDocs, getDocsFromServer, limit, orderBy, query, setDoc, terminate, updateDoc,
  waitForPendingWrites, where, writeBatch, type Query,
} from 'firebase/firestore';
import { lugarLabel } from '../domain/orders';
import { MENU_TEMPLATE } from '../domain/template';
import { summarizeDay, type DaySummary } from '../domain/reports';
import type { Gasto, Lugar, Order, PayMethod, Payment, Product, Role, Staff, StockDay, Station } from '../domain/types';
import type { Debt } from '../domain/payments';
import { now } from '../lib/clock';
import { notify } from '../lib/notify';
import { toCantina, toGasto, toOrder, toPayment, toResumen, toStockDay, type Cierre, type Resumen } from './converters';
import { auth, db } from './firebase';
import type { Session } from './session';

const col = (cid: string, name: string) => collection(db, 'cantinas', cid, name);
const ref = (cid: string, name: string, id: string) => doc(db, 'cantinas', cid, name, id);

function explain(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? '';
  if (code === 'permission-denied') return 'no tenés permiso (o cambió algo mientras no había señal)';
  if (code === 'unavailable' || code === 'timeout') return 'no hay conexión';
  return code || 'error inesperado';
}

/** Escritura en segundo plano: si falla (al sincronizar), se avisa con un toast. */
function background(p: Promise<unknown>, what: string): void {
  p.catch((err) => {
    console.error(what, err);
    notify(`No se pudo ${what}: ${explain(err)}.`, 'warn');
  });
}

/** Para lo que sí necesita señal: espera la confirmación del servidor con un límite de tiempo. */
async function confirmed<T>(p: Promise<T>, ms = 15_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export class ActionError extends Error {}
const fail = (err: unknown, prefix: string): never => {
  throw new ActionError(`${prefix}: ${explain(err)}.`);
};

/** Código aleatorio sin letras confusas (l/1, o/0). 32 símbolos → sin sesgo con bytes al azar. */
export function randomCode(len = 12): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(len)), (b) => alphabet[b % alphabet.length]).join('');
}

export const randomPin = () => String(crypto.getRandomValues(new Uint16Array(1))[0]! % 10_000).padStart(4, '0');

// ---------------------------------------------------------------- sesión

/** Qué se estaba haciendo al entrar con Google, para retomarlo si el login fue por redirección. */
export type PendingGoogle = { kind: 'organizer' } | { kind: 'join'; cid: string; code: string; staffId: string };
export interface GoogleResume {
  user: User;
  pending: PendingGoogle;
}

const PENDING_KEY = 'cantina-google-pendiente';
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Entrar con Google. En compu y Android abre una ventanita (popup). En iPhone con la app instalada la ventanita
 * no anda bien, así que se usa redirección: la página va a Google y vuelve; al volver, App retoma `pending`.
 */
export async function signInWithGoogle(pending: PendingGoogle): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const redirect = async (): Promise<never> => {
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    } catch {
      /* sin almacenamiento: al volver habrá que tocar el botón de nuevo */
    }
    await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
    return new Promise<never>(() => undefined); // la página se va a Google
  };
  if (isIOS() && isStandalone()) return redirect();
  try {
    return (await signInWithPopup(auth, provider, browserPopupRedirectResolver)).user;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code ?? '';
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(code)) return redirect();
    throw err;
  }
}

/** Al volver de Google por redirección: quién entró y qué estaba haciendo. */
export async function finishGoogleRedirect(): Promise<GoogleResume | null> {
  let pending: PendingGoogle | null = null;
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    pending = raw ? (JSON.parse(raw) as PendingGoogle) : null;
  } catch {
    pending = null;
  }
  // lo guardado en el celular se valida igual que un link (podría estar manipulado)
  const validJoin = (p: Partial<Extract<PendingGoogle, { kind: 'join' }>>) =>
    /^[A-Za-z0-9_-]{1,64}$/.test(p.cid ?? '') && /^[A-Za-z0-9_-]{1,40}$/.test(p.staffId ?? '') && /^[a-z0-9-]{10,64}$/.test(p.code ?? '');
  if (!pending || !(pending.kind === 'organizer' || (pending.kind === 'join' && validJoin(pending)))) return null;
  const result = await getRedirectResult(auth, browserPopupRedirectResolver).catch(() => null);
  const user = result?.user ?? auth.currentUser;
  return user && !user.isAnonymous ? { user, pending } : null;
}

async function ensureUser(): Promise<User> {
  return auth.currentUser ?? (await signInAnonymously(auth)).user;
}

/** Cantinas creadas por esta cuenta de Google (para entrar desde otro celular). */
export async function findOwnedCantinas(uid: string) {
  try {
    const snap = await confirmed(getDocsFromServer(query(collection(db, 'cantinas'), where('ownerUid', '==', uid))));
    return snap.docs.map((d) => toCantina(d.id, d.data())).filter((c) => c !== null);
  } catch (err) {
    return fail(err, 'No se pudieron buscar tus cantinas');
  }
}

/** Si esta cuenta de Google está habilitada para crear cantinas (lista cargada en la consola de Firebase). */
export async function canCreateCantinas(user: User): Promise<boolean> {
  if (!user.email) return false;
  const snap = await confirmed(getDoc(doc(db, 'creators', user.email))).catch(() => null);
  return !!snap?.exists();
}

/** Si este dispositivo ya estaba unido a la cantina, devuelve su sesión. */
export async function existingSession(cid: string, uid: string): Promise<Session | null> {
  const snap = await getDoc(ref(cid, 'members', uid)).catch(() => null);
  const staffId = snap?.exists() ? snap.data().staffId : null;
  return typeof staffId === 'string' ? { cid, staffId } : null;
}

/** Crea la cantina con su dueña como organizadora y la carta de ejemplo. Los links personales se crean en Equipo. */
export async function createCantina(input: { name: string; ownerName: string; letter: string; user: User; withTemplate: boolean }): Promise<Session> {
  const { user } = input;
  try {
    const cantinaRef = doc(collection(db, 'cantinas'));
    const cid = cantinaRef.id;
    // en orden y esperando al servidor: cada paso lo autorizan las reglas según el anterior
    await confirmed(
      setDoc(cantinaRef, {
        name: input.name, ownerUid: user.uid, goal: 0, alias: '', kitchenScreen: true, whatsapp: '', practice: false,
        cobraCaja: false, coordina: false, createdAt: now(),
      }),
    );
    const staffRef = doc(col(cid, 'staff'));
    await confirmed(setDoc(staffRef, { name: input.ownerName, role: 'admin', letter: input.letter, active: true }));
    await confirmed(setDoc(ref(cid, 'staffSecrets', staffRef.id), { email: user.email ?? '' }));
    await confirmed(setDoc(ref(cid, 'members', user.uid), { staffId: staffRef.id, joinedAt: now() }));
    if (input.withTemplate) {
      const batch = writeBatch(db);
      for (const p of MENU_TEMPLATE) batch.set(doc(col(cid, 'products')), p);
      await confirmed(batch.commit());
    }
    return { cid, staffId: staffRef.id };
  } catch (err) {
    return fail(err, 'No se pudo crear la cantina');
  }
}

/** Une este dispositivo a la cantina como la persona elegida (PIN, o Google si es organizadora). */
export async function joinCantina(input: { cid: string; staffId: string; invite: string; pin?: string; user?: User }): Promise<Session> {
  try {
    const user = input.user ?? (await ensureUser());
    const data: Record<string, unknown> = { staffId: input.staffId, invite: input.invite, joinedAt: now() };
    if (input.pin !== undefined) data.pin = input.pin;
    await confirmed(setDoc(ref(input.cid, 'members', user.uid), data));
    return { cid: input.cid, staffId: input.staffId };
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === 'permission-denied') {
      throw new ActionError(input.pin !== undefined ? 'PIN incorrecto, o el link ya no es válido.' : 'Esa cuenta de Google no es la registrada para esta persona, o el link ya no es válido.');
    }
    return fail(err, 'No se pudo entrar');
  }
}

/** Sale de la cantina en este dispositivo. Después hay que llamar a resetDevice (lo hace App al salir). */
export async function leaveCantina(cid: string): Promise<void> {
  // primero tiene que subir todo lo pendiente (también cierres de caja, stock y ajustes)
  try {
    await confirmed(waitForPendingWrites(db), 20_000);
  } catch {
    throw new ActionError('Hay cambios que todavía no se subieron. Esperá a tener señal y probá de nuevo.');
  }
  const user = auth.currentUser;
  // una organizadora con Google mantiene su membresía (le sirve en otros celulares)
  if (user?.isAnonymous) await confirmed(deleteDoc(ref(cid, 'members', user.uid))).catch(() => undefined);
}

/**
 * Cierra la sesión y borra lo que la app guardó en este dispositivo (pedidos, PINs que vio una organizadora,
 * preferencias): en una tablet compartida no queda nada. Después hay que recargar la página.
 */
export async function resetDevice(): Promise<void> {
  await signOut(auth).catch(() => undefined);
  await terminate(db).catch(() => undefined);
  await clearIndexedDbPersistence(db).catch(() => undefined);
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cantina-')) localStorage.removeItem(k);
    sessionStorage.clear();
  } catch {
    /* sin almacenamiento: no hay nada que borrar */
  }
}

// ---------------------------------------------------------------- pedidos

export function sendOrder(cid: string, order: Omit<Order, 'id'>): string {
  const r = doc(col(cid, 'orders'));
  background(setDoc(r, order), `guardar el pedido ${order.code}`);
  return r.id;
}

export function markStage(cid: string, o: Order, field: 'prepAt' | 'readyAt'): void {
  background(updateDoc(ref(cid, 'orders', o.id), { [field]: now() }), `actualizar el pedido ${o.code}`);
}

/** Coordinación manda el pedido a cocina. */
export function sendToKitchen(cid: string, o: Order): void {
  background(updateDoc(ref(cid, 'orders', o.id), { coordAt: now() }), `mandar a cocina ${o.code}`);
}

/** El mozo pide la cuenta de la mesa: le llega a la caja, que la cobra. */
export function requestBill(cid: string, orders: Order[]): void {
  const batch = writeBatch(db);
  const t = now();
  for (const o of orders) if (!o.billAt && o.closedAt === null) batch.update(ref(cid, 'orders', o.id), { billAt: t });
  background(batch.commit(), 'pedir la cuenta');
}

export function markDelivered(cid: string, o: Order, by: string, to: NonNullable<Order['deliveredTo']>): void {
  background(updateDoc(ref(cid, 'orders', o.id), { deliveredAt: now(), done: true, deliveredBy: by, deliveredTo: to }), `marcar entregado ${o.code}`);
}

export function voidOrder(cid: string, o: Order, staffId: string, reason: string): void {
  const t = now();
  const data: Record<string, unknown> = { voidedAt: t, voidReason: reason.slice(0, 120), voidedBy: staffId, done: true };
  // un pedido abierto anulado sale de la mesa: queda cerrado
  if (o.closedAt === null) Object.assign(data, { closedAt: t, closedBy: staffId });
  background(updateDoc(ref(cid, 'orders', o.id), data), `anular el pedido ${o.code}`);
}

/**
 * Cobros vigentes (no anulados, que no son de deudas) que cubren un pedido, de cualquier día. Además avisa si
 * alguno es un "a cuenta" que ya tiene pagos de la deuda (en ese caso no se puede anular sin anular esos pagos).
 */
export async function fetchActivePaymentsOfOrder(cid: string, orderId: string): Promise<{ payments: Payment[]; conPagos: boolean }> {
  const snap = await getDocs(query(col(cid, 'payments'), where('orderIds', 'array-contains', orderId)));
  const payments = snap.docs.map((d) => toPayment(d.id, d.data())).filter((x): x is Payment => x !== null && !x.voidedAt && !x.deuda);
  let conPagos = false;
  for (const p of payments) {
    if (p.method !== 'cuenta') continue;
    const cobros = await getDocs(query(col(cid, 'payments'), where('deuda', '==', p.id)));
    if (cobros.docs.some((d) => !d.data().voidedAt)) conPagos = true;
  }
  return { payments, conPagos };
}

/** Cuánto vuelve a quedar para cobrar de los otros pedidos de un cobro que se anula (pedidos no anulados). */
export async function fetchOthersOwed(cid: string, orderId: string, payments: Payment[]): Promise<number> {
  const ids = [...new Set(payments.flatMap((p) => p.orderIds))].filter((id) => id !== orderId);
  let totals = 0;
  for (const id of ids) {
    const s = await getDoc(ref(cid, 'orders', id));
    const o = s.exists() ? toOrder(s.id, s.data()) : null;
    if (o && !o.voidedAt) totals += o.total;
  }
  return totals;
}

/** Anula un pedido ya cobrado junto con sus cobros (todo o nada). Los otros pedidos de esos cobros vuelven a quedar para cobrar. */
export function voidOrderAndPayments(cid: string, o: Order, staffId: string, reason: string, paymentIds: string[]): void {
  const t = now();
  const batch = writeBatch(db);
  batch.update(ref(cid, 'orders', o.id), { voidedAt: t, voidReason: reason.slice(0, 120), voidedBy: staffId, done: true });
  for (const id of paymentIds) batch.update(ref(cid, 'payments', id), { voidedAt: t, voidedBy: staffId });
  background(batch.commit(), `anular el pedido ${o.code} y su cobro`);
}

export interface PaymentPart {
  amount: number;
  method: PayMethod;
  received?: number;
  /** A cuenta: nombre y teléfono de quien queda debiendo. */
  deudor?: string;
  tel?: string;
}

type Who = Pick<Staff, 'id' | 'name'>;

function paymentDoc(jornada: string, orderIds: string[], label: string, lugar: Lugar, part: PaymentPart, by: Who, at: number, practice = false): Omit<Payment, 'id'> {
  const p: Omit<Payment, 'id'> = { jornada, orderIds, label, lugar, amount: part.amount, method: part.method, by: by.id, byName: by.name, at };
  if (part.received !== undefined && part.method === 'efectivo') p.received = part.received;
  if (part.method === 'cuenta') {
    p.deudor = (part.deudor ?? '').trim().slice(0, 40);
    p.tel = (part.tel ?? '').trim().slice(0, 25);
  }
  if (practice) p.practice = true;
  return p;
}

/** Cobrar (todo o una parte de) una deuda anotada. Cuenta como plata del día en que se cobra. */
export function collectDebt(cid: string, input: { debt: Debt; amount: number; method: PayMethod; received?: number; jornada: string; by: Who; practice?: boolean }): void {
  const o = input.debt.origin;
  const p = paymentDoc(input.jornada, o.orderIds, `Deuda · ${o.deudor ?? ''}`.slice(0, 60), o.lugar, { amount: input.amount, method: input.method, received: input.received }, input.by, now(), input.practice);
  p.deuda = o.id;
  background(setDoc(doc(col(cid, 'payments')), p), `cobrar la deuda de ${o.deudor ?? ''}`);
}

/** Todos los cobros "a cuenta" y los cobros de deudas (de todas las jornadas), para Anotados. */
export function debtQueries(cid: string): [Query, Query] {
  return [query(col(cid, 'payments'), where('method', '==', 'cuenta')), query(col(cid, 'payments'), where('deuda', '!=', null))];
}

/**
 * Cobrar y cerrar una mesa: los cobros y el cierre de todos sus pedidos van juntos (todo o nada).
 * Si mientras tanto alguien cerró la misma mesa desde otro celular, no se cobra dos veces: falla entero.
 */
/** Devuelve cuándo quedó guardado (sin señal, recién cuando vuelve); los errores ya se avisan solos. */
export function closeTab(cid: string, input: { jornada: string; orderIds: string[]; label: string; lugar: Lugar; parts: PaymentPart[]; by: Who; practice?: boolean; aRendir?: boolean; alreadyClosed?: string[] }): Promise<void> {
  const batch = writeBatch(db);
  const at = now();
  for (const part of input.parts) {
    const p = paymentDoc(input.jornada, input.orderIds, input.label, input.lugar, part, input.by, at, input.practice);
    // el efectivo que cobra un mozo (no la caja) hay que rendirlo a la caja
    if (input.aRendir && part.method === 'efectivo') p.aRendir = true;
    batch.set(doc(col(cid, 'payments')), p);
  }
  // los pedidos que ya estaban cerrados (mesa que volvió a cobrarse tras anular un cobro) no se tocan:
  // closedAt se escribe una sola vez
  for (const id of input.orderIds) if (!input.alreadyClosed?.includes(id)) batch.update(ref(cid, 'orders', id), { closedAt: at, closedBy: input.by.id });
  const commit = batch.commit();
  background(commit, `cerrar ${input.label}`);
  return commit.then(
    () => undefined,
    () => undefined,
  );
}

/** Venta directa en la caja: el pedido nace cobrado y cerrado, con su cobro, en una sola escritura. `aRendir`: el efectivo lo cobra alguien que no es la caja. */
export function cajaSale(cid: string, order: Omit<Order, 'id'>, parts: PaymentPart[], by: Who, aRendir = false): string {
  const batch = writeBatch(db);
  const orderRef = doc(col(cid, 'orders'));
  batch.set(orderRef, order);
  for (const part of parts) {
    const p = paymentDoc(order.jornada, [orderRef.id], lugarLabel(order), 'caja', part, by, order.sentAt, order.practice);
    // fuera de la caja (la Cantina), el efectivo hay que rendirlo a la caja
    if (aRendir && part.method === 'efectivo') p.aRendir = true;
    batch.set(doc(col(cid, 'payments')), p);
  }
  background(batch.commit(), `registrar la venta ${order.code}`);
  return orderRef.id;
}

export function voidPayment(cid: string, paymentId: string, staffId: string): void {
  background(updateDoc(ref(cid, 'payments', paymentId), { voidedAt: now(), voidedBy: staffId }), 'anular el cobro');
}

/**
 * Se cargó mal cómo pagó (ej. efectivo y era transferencia): en una sola escritura se anula ese cobro y queda
 * uno nuevo, igual pero con el medio correcto, a nombre de quien lo corrige (la caja). Mismo día y mismos
 * pedidos: la venta nunca queda "sin cobrar" en el medio.
 */
export function changePaymentMethod(cid: string, p: Payment, method: PayMethod, by: Who): void {
  const batch = writeBatch(db);
  const at = now();
  batch.update(ref(cid, 'payments', p.id), { voidedAt: at, voidedBy: by.id });
  const fixed = paymentDoc(p.jornada, p.orderIds, p.label, p.lugar, { amount: p.amount, method }, by, at, p.practice === true);
  if (p.deuda) fixed.deuda = p.deuda;
  batch.set(doc(col(cid, 'payments')), fixed);
  background(batch.commit(), `corregir el cobro de ${p.label}`);
}

/** Todos los cobros (también los anulados) que incluyen alguno de estos pedidos, de cualquier día. */
export async function fetchPaymentsOfOrders(cid: string, orderIds: string[]): Promise<Payment[]> {
  const found = new Map<string, Payment>();
  for (let i = 0; i < orderIds.length; i += 30) {
    const snap = await getDocs(query(col(cid, 'payments'), where('orderIds', 'array-contains-any', orderIds.slice(i, i + 30))));
    for (const d of snap.docs) {
      const p = toPayment(d.id, d.data());
      if (p) found.set(p.id, p);
    }
  }
  return [...found.values()];
}

/** Gastos de una jornada (solo la caja los puede leer). */
export async function fetchGastos(cid: string, jornada: string): Promise<Gasto[]> {
  const snap = await getDocs(query(col(cid, 'gastos'), where('jornada', '==', jornada)));
  return snap.docs.map((d) => toGasto(d.id, d.data())).filter((x) => x !== null);
}

/** Vuelve a calcular el resumen de un día pasado (después de cobrar algo de ese día). Mantiene el cierre de caja. */
export async function refreshResumen(cid: string, jornada: string): Promise<void> {
  const [{ orders, payments }, gastos] = await Promise.all([fetchJornada(cid, jornada), fetchGastos(cid, jornada)]);
  if (orders.length) saveResumen(cid, summarizeDay(jornada, orders, payments, gastos));
}

/** La caja vio la transferencia / el pago de MP acreditado en la cuenta. */
export function verifyPayment(cid: string, paymentId: string, staffId: string): void {
  background(updateDoc(ref(cid, 'payments', paymentId), { verifiedAt: now(), verifiedBy: staffId }), 'marcar el cobro como acreditado');
}

/** La caja recibió el efectivo que un mozo cobró (rendición). */
export function markRendido(cid: string, paymentIds: string[], staffId: string): void {
  const batch = writeBatch(db);
  const at = now();
  for (const id of paymentIds) batch.update(ref(cid, 'payments', id), { rendidoAt: at, rendidoBy: staffId });
  background(batch.commit(), 'confirmar la rendición del efectivo');
}

export function addGasto(cid: string, input: { jornada: string; concepto: string; monto: number; deCaja: boolean; by: Who; practice?: boolean }): void {
  const data: Omit<Gasto, 'id'> = {
    jornada: input.jornada,
    concepto: input.concepto.trim().slice(0, 60),
    monto: input.monto,
    deCaja: input.deCaja,
    by: input.by.id,
    byName: input.by.name,
    at: now(),
  };
  if (input.practice) data.practice = true;
  background(setDoc(doc(col(cid, 'gastos')), data), 'guardar el gasto');
}

export function voidGasto(cid: string, id: string, staffId: string): void {
  background(updateDoc(ref(cid, 'gastos', id), { voidedAt: now(), voidedBy: staffId }), 'anular el gasto');
}

/** Pedidos y cobros de otra jornada (reportes). Sin señal devuelve lo que haya en el celular. */
export async function fetchJornada(cid: string, jornada: string): Promise<{ orders: Order[]; payments: Payment[] }> {
  const [o, p] = await Promise.all([
    getDocs(query(col(cid, 'orders'), where('jornada', '==', jornada))),
    getDocs(query(col(cid, 'payments'), where('jornada', '==', jornada))),
  ]);
  return {
    orders: o.docs.map((d) => toOrder(d.id, d.data())).filter((x) => x !== null),
    payments: p.docs.map((d) => toPayment(d.id, d.data())).filter((x) => x !== null),
  };
}

// ---------------------------------------------------------------- stock, faltantes y resúmenes

/** Cuánto hay hoy de un producto (se fusiona con lo que cargaron otros). */
export function setStock(cid: string, jornada: string, items: Record<string, number>): void {
  background(setDoc(ref(cid, 'stock', jornada), { jornada, items, updatedAt: now() }, { merge: true }), 'guardar el stock');
}

/** El último stock cargado antes de esta jornada (para arrancar con lo que quedó). */
export async function fetchLastStock(cid: string, before: string): Promise<StockDay | null> {
  const snap = await getDocs(query(col(cid, 'stock'), where('jornada', '<', before), orderBy('jornada', 'desc'), limit(1)));
  const d = snap.docs[0];
  return d ? toStockDay(d.id, d.data()) : null;
}

export function addFaltante(cid: string, by: Who, text: string): void {
  background(
    setDoc(doc(col(cid, 'faltantes')), { text: text.trim().slice(0, 100), by: by.id, byName: by.name, at: now(), resolvedAt: null }),
    'avisar el faltante',
  );
}

export function resolveFaltante(cid: string, id: string, staffId: string): void {
  background(updateDoc(ref(cid, 'faltantes', id), { resolvedAt: now(), resolvedBy: staffId }), 'marcar el faltante');
}

/** Guarda el resumen de una jornada (y el cierre de caja, si lo hubo). Se puede rehacer. */
export function saveResumen(cid: string, summary: DaySummary, cierre?: Cierre): void {
  const data: Record<string, unknown> = { ...summary, updatedAt: now() };
  if (cierre) data.cierre = cierre;
  background(setDoc(ref(cid, 'resumenes', summary.jornada), data, { merge: true }), `guardar el resumen del ${summary.jornada}`);
}

export async function fetchResumenes(cid: string, from: string, to: string): Promise<Resumen[]> {
  const snap = await getDocs(query(col(cid, 'resumenes'), where('jornada', '>=', from), where('jornada', '<=', to)));
  return snap.docs.map((d) => toResumen(d.id, d.data())).filter((x) => x !== null);
}

// ---------------------------------------------------------------- menú

export function saveProduct(cid: string, id: string | null, data: Omit<Product, 'id'>): void {
  const r = id ? ref(cid, 'products', id) : doc(col(cid, 'products'));
  background(setDoc(r, data), `guardar "${data.name}"`);
}

export function setProductOut(cid: string, p: Product, out: boolean): void {
  background(updateDoc(ref(cid, 'products', p.id), { out }), `marcar "${p.name}"`);
}

/** Cambia muchos precios de una vez (ej. "subir todo 10 %"). */
export function updatePrices(cid: string, changes: Array<{ id: string; price: number }>): void {
  for (let i = 0; i < changes.length; i += 400) {
    const batch = writeBatch(db);
    for (const c of changes.slice(i, i + 400)) batch.update(ref(cid, 'products', c.id), { price: c.price });
    background(batch.commit(), 'cambiar los precios');
  }
}

/** Cambia precio, categoría, lugar y/o descripción de varios productos de una vez (pegar lista). */
export function updateProducts(
  cid: string,
  changes: Array<{ id: string; data: Partial<{ price: number; cat: string; station: Station; desc: string; orden: number }> }>,
): void {
  for (let i = 0; i < changes.length; i += 400) {
    const batch = writeBatch(db);
    for (const c of changes.slice(i, i + 400)) batch.update(ref(cid, 'products', c.id), c.data);
    background(batch.commit(), 'cambiar los productos');
  }
}

/** Cambia el nombre de una categoría en todos sus productos. */
/** `catOrder`: el orden de categorías con el nombre nuevo (si la carta tiene un orden elegido), en la misma escritura. */
export function renameCategory(cid: string, productIds: string[], cat: string, catOrder?: string[]): void {
  const batch = writeBatch(db);
  for (const id of productIds) batch.update(ref(cid, 'products', id), { cat: cat.trim().slice(0, 40) });
  if (catOrder) batch.update(doc(db, 'cantinas', cid), { catOrder });
  background(batch.commit(), 'cambiar el nombre de la categoría');
}

/** El orden de las categorías de la carta (lo cambia la caja). */
export function setCatOrder(cid: string, catOrder: string[]): void {
  background(updateDoc(doc(db, 'cantinas', cid), { catOrder: catOrder.slice(0, 200) }), 'cambiar el orden de la carta');
}

/** El lugar de cada producto dentro de su categoría. */
export function setProductOrder(cid: string, changes: Array<{ id: string; orden: number }>): void {
  for (let i = 0; i < changes.length; i += 400) {
    const batch = writeBatch(db);
    for (const c of changes.slice(i, i + 400)) batch.update(ref(cid, 'products', c.id), { orden: c.orden });
    background(batch.commit(), 'cambiar el orden de la carta');
  }
}

/** Menú para clientes (se lee sin login con el link). Solo nombre, precio, categoría y agotado. */
export interface PublicMenu {
  name: string;
  whatsapp: string;
  items: Array<{ id: string; n: string; p: number; c: string; o: boolean; d?: string }>;
}

export function publishPublicMenu(cid: string, menu: PublicMenu): Promise<void> {
  return setDoc(doc(db, 'publicMenus', cid), { ...menu, updatedAt: now() });
}

export function importProducts(cid: string, list: Array<Omit<Product, 'id'>>): void {
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(db);
    for (const p of list.slice(i, i + 400)) batch.set(doc(col(cid, 'products')), p);
    background(batch.commit(), 'importar los productos');
  }
}

// ---------------------------------------------------------------- equipo

export function saveStaff(
  cid: string,
  id: string | null,
  data: { name: string; role: Role; letter: string; active: boolean },
  secret: { pin?: string; email?: string } | null,
): string {
  const r = id ? ref(cid, 'staff', id) : doc(col(cid, 'staff'));
  background(setDoc(r, data satisfies Omit<Staff, 'id'>), `guardar a ${data.name}`);
  if (secret) background(setDoc(ref(cid, 'staffSecrets', r.id), secret), `guardar el PIN de ${data.name}`);
  return r.id;
}

export async function fetchSecrets(cid: string): Promise<Record<string, { pin?: string; email?: string }>> {
  const snap = await getDocs(col(cid, 'staffSecrets'));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as { pin?: string; email?: string }]));
}

/** Link personal vigente de cada persona: staffId → código. */
export async function fetchInvites(cid: string): Promise<Record<string, string>> {
  const snap = await getDocs(col(cid, 'invites'));
  const out: Record<string, string> = {};
  for (const d of snap.docs) {
    const staffId = d.data().staffId;
    if (typeof staffId === 'string') out[staffId] = d.id;
  }
  return out;
}

/** Crea el link personal de alguien: queda listo al instante (se sube solo) y devuelve el código. */
export function createInvite(cid: string, staffId: string, by: string): string {
  const code = randomCode();
  background(setDoc(ref(cid, 'invites', code), { createdAt: now(), by, staffId }), 'crear el link');
  return code;
}

/** Link personal nuevo: los anteriores de esa persona dejan de servir (sus celulares ya unidos siguen adentro). */
export function renewInvite(cid: string, staffId: string, previous: string | null, by: string): string {
  const code = randomCode();
  const batch = writeBatch(db);
  if (previous) batch.delete(ref(cid, 'invites', previous));
  batch.set(ref(cid, 'invites', code), { createdAt: now(), by, staffId });
  background(batch.commit(), 'generar el link nuevo');
  // y cualquier otro link viejo de esa persona
  getDocsFromServer(query(col(cid, 'invites'), where('staffId', '==', staffId)))
    .then((snap) => snap.docs.filter((d) => d.id !== code).forEach((d) => background(deleteDoc(d.ref), 'borrar un link viejo')))
    .catch(() => undefined);
  return code;
}

export interface Member {
  uid: string;
  staffId: string;
  joinedAt: number;
}

export async function fetchMembers(cid: string): Promise<Member[]> {
  const snap = await getDocs(col(cid, 'members'));
  return snap.docs.map((d) => ({ uid: d.id, staffId: String(d.data().staffId ?? ''), joinedAt: Number(d.data().joinedAt ?? 0) }));
}

export function removeMember(cid: string, uid: string): void {
  background(deleteDoc(ref(cid, 'members', uid)), 'quitar el acceso');
}

export function saveSettings(
  cid: string,
  s: Partial<{ name: string; alias: string; goal: number; kitchenScreen: boolean; whatsapp: string; practice: boolean; cobraCaja: boolean; coordina: boolean }>,
): void {
  background(updateDoc(doc(db, 'cantinas', cid), s), 'guardar los ajustes');
}

/**
 * Cambia solo el WhatsApp de pedidos (lo puede hacer cualquiera del equipo, p. ej. la Cantina). También lo
 * actualiza en el menú público, así la carta de los clientes usa el número nuevo aunque no haya una caja abierta.
 */
export async function saveWhatsapp(cid: string, whatsapp: string): Promise<void> {
  const wa = whatsapp.replace(/\D/g, '').slice(0, 15);
  const batch = writeBatch(db);
  batch.update(doc(db, 'cantinas', cid), { whatsapp: wa });
  let hasMenu = false;
  try {
    hasMenu = (await getDoc(doc(db, 'publicMenus', cid))).exists();
  } catch {
    // sin señal y sin copia: se actualiza la cantina y la caja republica la carta cuando pueda
  }
  if (hasMenu) batch.update(doc(db, 'publicMenus', cid), { whatsapp: wa });
  background(batch.commit(), 'guardar el WhatsApp de pedidos');
}

// ---------------------------------------------------------------- registro de cortes y errores

export function logEvent(cid: string, staffId: string, kind: string, extra: { ms?: number; pending?: number; detail?: string } = {}): void {
  const data = { by: staffId, kind, at: now(), ua: navigator.userAgent.slice(0, 200), ...extra };
  if (data.detail) data.detail = data.detail.slice(0, 500);
  // si falla no se avisa: es solo diagnóstico
  setDoc(doc(col(cid, 'logs')), data).catch(() => undefined);
}
