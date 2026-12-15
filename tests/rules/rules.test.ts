// Tests de las reglas de seguridad contra el emulador de Firestore: npm run test:rules
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

let env: RulesTestEnvironment;

const T = Date.parse('2026-12-05T21:00:00-03:00');
const CID = 'c1';
// links personales: cada persona tiene el suyo
const INV = { lucia: 'inv-lucia-0001', carla: 'inv-carla-0002', caro: 'inv-caro-00003', pedro: 'inv-pedro-0004', martina: 'inv-martina-05', coco: 'inv-coco-00006' } as const;
const P = (path: string) => `cantinas/${CID}/${path}`;

const google = (uid: string, email: string) =>
  env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: 'google.com' } }).firestore();
const anon = (uid: string) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();

// dispositivos ya unidos (ver seed)
const owner = () => google('owner', 'ana@gmail.com'); // Ana, dueña y organizadora
const lucia = () => anon('dev-lucia'); // equipo (moza)
const carla = () => anon('dev-carla'); // equipo (cocina)
const caro = () => anon('dev-caro'); // caja
const pedro = () => anon('dev-pedro'); // desactivado
const stranger = () => anon('stranger'); // abrió el link pero no se unió
const coco = () => anon('dev-coco'); // coordinación

const burgerItem = { pid: 'burger', name: 'Hamburguesa', price: 5500, qty: 1, cat: 'Comida', station: 'cocina', note: '' };
const cocaItem = { pid: 'coca', name: 'Gaseosa', price: 2000, qty: 1, cat: 'Bebida', station: 'directo', note: '' };
const newOrder = (extra: Record<string, unknown> = {}) => ({
  jornada: '2026-12-05', code: 'L-2', seq: 2, lugar: 'mesa', mesa: 4, cliente: null, note: '', items: [burgerItem], total: 5500,
  kitchen: true, by: 'lucia', byName: 'Lucía', sentAt: T, done: false, closedAt: null, ...extra,
});
const newPayment = (extra: Record<string, unknown> = {}) => ({
  jornada: '2026-12-05', orderIds: ['o1'], label: 'Mesa 4', lugar: 'mesa', amount: 5500, method: 'efectivo', received: 10000,
  by: 'lucia', byName: 'Lucía', at: T, ...extra,
});
const product = { name: 'Hamburguesa', price: 5500, cat: 'Comida', station: 'cocina', stock: false, out: false, active: true };
const voidBy = (staffId: string, extra: Record<string, unknown> = {}) =>
  ({ voidedAt: T + 9, voidReason: 'error', voidedBy: staffId, done: true, closedAt: T + 9, closedBy: staffId, ...extra });

async function seed() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    // cobraCaja: false = los mozos también cobran (los tests de abajo lo usan); el modo "toda la plata por la caja" tiene su propio bloque
    await db.doc(`cantinas/${CID}`).set({ name: 'Cantina G1', ownerUid: 'owner', goal: 0, alias: '', whatsapp: '5491122334455', practice: false, createdAt: T, cobraCaja: false });
    const staff: Record<string, [string, string, string, boolean]> = {
      ana: ['Ana', 'admin', 'A', true],
      martina: ['Martina', 'admin', 'M', true],
      lucia: ['Lucía', 'equipo', 'L', true],
      coco: ['Coco', 'coordinacion', 'O', true],
      carla: ['Carla', 'equipo', 'C', true],
      caro: ['Caro', 'caja', 'K', true],
      pedro: ['Pedro', 'equipo', 'P', false],
    };
    for (const [id, [name, role, letter, active]] of Object.entries(staff)) {
      await db.doc(P(`staff/${id}`)).set({ name, role, letter, active });
    }
    await db.doc(P('staffSecrets/ana')).set({ email: 'ana@gmail.com' });
    await db.doc(P('staffSecrets/martina')).set({ email: 'martina@gmail.com' });
    await db.doc(P('staffSecrets/lucia')).set({ pin: '1234' });
    await db.doc(P('staffSecrets/carla')).set({ pin: '5678' });
    await db.doc(P('staffSecrets/caro')).set({ pin: '4321' });
    await db.doc(P('staffSecrets/pedro')).set({ pin: '0000' });
    for (const [staffId, code] of Object.entries(INV)) await db.doc(P(`invites/${code}`)).set({ createdAt: T, by: 'ana', staffId });
    await db.doc(P('members/owner')).set({ staffId: 'ana', joinedAt: T });
    await db.doc(P('staffSecrets/coco')).set({ pin: '1234' });
    for (const [uid, staffId, pin] of [['dev-lucia', 'lucia', '1234'], ['dev-carla', 'carla', '5678'], ['dev-caro', 'caro', '4321'], ['dev-pedro', 'pedro', '0000'], ['dev-coco', 'coco', '1234']]) {
      await db.doc(P(`members/${uid}`)).set({ staffId, invite: INV[staffId as keyof typeof INV], pin, joinedAt: T });
    }
    await db.doc(P('products/burger')).set(product);
    await db.doc(P('orders/o1')).set(newOrder({ code: 'L-1', seq: 1 }));
    await db.doc(P('payments/pay1')).set(newPayment());
    // cuentas habilitadas para crear cantinas (se cargan en la consola)
    await db.doc('creators/sofi@gmail.com').set({ addedAt: T });
  });
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cantina-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

describe('acceso', () => {
  it('sin iniciar sesión no se lee nada', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(db.doc(`cantinas/${CID}`).get());
    await assertFails(db.collection(P('orders')).get());
  });

  it('quien abrió su link ve el nombre de la cantina y el suyo, pero no la lista del equipo, pedidos, menú ni cobros', async () => {
    await assertSucceeds(stranger().doc(`cantinas/${CID}`).get());
    await assertSucceeds(stranger().doc(P('staff/lucia')).get());
    await assertFails(stranger().collection(P('staff')).get()); // los nombres del equipo, solo para el equipo
    await assertSucceeds(lucia().collection(P('staff')).get());
    await assertFails(stranger().collection(P('orders')).get());
    await assertFails(stranger().collection(P('products')).get());
    await assertFails(stranger().collection(P('payments')).get());
  });

  it('nadie puede listar todas las cantinas', async () => {
    await assertFails(stranger().collection('cantinas').get());
    await assertFails(lucia().collection('cantinas').get());
  });

  it('PINs, emails e invitaciones solo los ven las organizadoras', async () => {
    await assertFails(lucia().doc(P('staffSecrets/lucia')).get());
    await assertFails(caro().doc(P('staffSecrets/lucia')).get());
    await assertFails(lucia().collection(P('invites')).get());
    await assertFails(carla().collection(P('members')).get());
    await assertSucceeds(owner().doc(P('staffSecrets/lucia')).get());
    await assertSucceeds(owner().collection(P('invites')).get());
  });

  it('alguien desactivado pierde el acceso en el acto', async () => {
    await assertFails(pedro().collection(P('orders')).get());
    await assertSucceeds(lucia().collection(P('orders')).get());
    await assertSucceeds(owner().doc(P('staff/lucia')).update({ active: false }));
    await assertFails(lucia().collection(P('orders')).get());
  });
});

describe('unirse con el link', () => {
  const join = (db: ReturnType<typeof anon>, uid: string, data: Record<string, unknown>) =>
    db.doc(P(`members/${uid}`)).set({ joinedAt: T, ...data });

  it('con su link y su PIN (equipo o caja)', async () => {
    await assertSucceeds(join(anon('dev-new'), 'dev-new', { staffId: 'lucia', invite: INV.lucia, pin: '1234' }));
    await assertSucceeds(join(anon('dev-new2'), 'dev-new2', { staffId: 'caro', invite: INV.caro, pin: '4321' }));
  });

  it('el link de una persona no sirve para otra: nadie puede probar PINs ajenos', async () => {
    await assertFails(join(anon('dev-new'), 'dev-new', { staffId: 'caro', invite: INV.lucia, pin: '4321' }));
    await assertFails(join(anon('dev-new'), 'dev-new', { staffId: 'ana', invite: INV.lucia }));
  });

  it('los links los crea una organizadora, uno por persona', async () => {
    await assertSucceeds(owner().doc(P('invites/inv-nuevo-00001')).set({ createdAt: T, by: 'ana', staffId: 'carla' }));
    await assertFails(owner().doc(P('invites/inv-grupal-0001')).set({ createdAt: T, by: 'ana' })); // link grupal: no
    await assertFails(owner().doc(P('invites/CON-MAYUSCULAS-1')).set({ createdAt: T, by: 'ana', staffId: 'carla' }));
    await assertFails(caro().doc(P('invites/inv-caja-000001')).set({ createdAt: T, by: 'caro', staffId: 'caro' }));
  });

  it('PIN incorrecto, invitación inválida o persona desactivada: no entra', async () => {
    await assertFails(join(anon('dev-new'), 'dev-new', { staffId: 'lucia', invite: INV.lucia, pin: '9999' }));
    await assertFails(join(anon('dev-new'), 'dev-new', { staffId: 'lucia', invite: 'otro-codigo-x', pin: '1234' }));
    await assertFails(join(anon('dev-new'), 'dev-new', { staffId: 'lucia', pin: '1234' }));
    await assertFails(join(anon('dev-new'), 'dev-new', { staffId: 'pedro', invite: INV.pedro, pin: '0000' }));
  });

  it('no se puede unir en nombre de otro dispositivo ni hacerse pasar por otra persona', async () => {
    await assertFails(join(anon('dev-new'), 'dev-otro', { staffId: 'lucia', invite: INV.lucia, pin: '1234' }));
    await assertFails(lucia().doc(P('members/dev-lucia')).update({ staffId: 'ana' }));
    await assertFails(lucia().doc(P('members/dev-lucia')).update({ staffId: 'carla' })); // con el PIN de Lucía
  });

  it('en el mismo celular se puede cambiar de persona con el link y el PIN de la otra', async () => {
    await assertSucceeds(join(lucia(), 'dev-lucia', { staffId: 'carla', invite: INV.carla, pin: '5678' }));
  });

  it('una organizadora entra solo con su cuenta de Google', async () => {
    await assertSucceeds(join(google('uid-martina', 'martina@gmail.com'), 'uid-martina', { staffId: 'martina', invite: INV.martina }));
    await assertFails(join(google('uid-x', 'otra@gmail.com'), 'uid-x', { staffId: 'martina', invite: INV.martina }));
    await assertFails(join(anon('dev-new'), 'dev-new', { staffId: 'martina', invite: INV.martina, pin: '' }));
  });

  it('la dueña arma su cantina nueva y se une sin invitación', async () => {
    const db = google('uid-sofi', 'sofi@gmail.com');
    await assertSucceeds(db.doc('cantinas/c2').set({ name: 'Cantina G2', ownerUid: 'uid-sofi', goal: 0, alias: '', createdAt: T }));
    await assertSucceeds(db.doc('cantinas/c2/staff/sofi').set({ name: 'Sofi', role: 'admin', letter: 'S', active: true }));
    await assertSucceeds(db.doc('cantinas/c2/staffSecrets/sofi').set({ email: 'sofi@gmail.com' }));
    await assertSucceeds(db.doc('cantinas/c2/members/uid-sofi').set({ staffId: 'sofi', joinedAt: T }));
    await assertSucceeds(db.doc('cantinas/c2/products/p1').set(product));
    // la dueña no puede entrar como otra organizadora sin el link de esa persona
    await assertSucceeds(db.doc('cantinas/c2/staff/vale').set({ name: 'Vale', role: 'admin', letter: 'V', active: true }));
    await assertSucceeds(db.doc('cantinas/c2/staffSecrets/vale').set({ email: 'vale@gmail.com' }));
    await assertFails(db.doc('cantinas/c2/members/uid-sofi').set({ staffId: 'vale', joinedAt: T }));
    // y no puede meterse en la cantina de otra
    await assertFails(db.doc(P('members/uid-sofi')).set({ staffId: 'ana', joinedAt: T }));
  });

  it('la organizadora decide si la cocina usa la pantalla, el WhatsApp y el modo práctica; el equipo no', async () => {
    await assertSucceeds(owner().doc(`cantinas/${CID}`).update({ kitchenScreen: false, whatsapp: '5491122334455', practice: true }));
    await assertFails(owner().doc(`cantinas/${CID}`).update({ whatsapp: 'https://evil.example' }));
    await assertFails(caro().doc(`cantinas/${CID}`).update({ practice: false }));
    await assertFails(caro().doc(`cantinas/${CID}`).update({ kitchenScreen: true }));
    await assertFails(owner().doc(`cantinas/${CID}`).update({ kitchenScreen: 'no' }));
  });

  it('solo con Google se crea una cantina, y a nombre propio', async () => {
    await assertFails(anon('dev-new').doc('cantinas/c3').set({ name: 'X', ownerUid: 'dev-new', goal: 0, alias: '', createdAt: T }));
    await assertFails(google('uid-sofi', 'sofi@gmail.com').doc('cantinas/c3').set({ name: 'X', ownerUid: 'owner', goal: 0, alias: '', createdAt: T }));
  });

  it('solo las cuentas habilitadas crean cantinas, y nadie se habilita solo', async () => {
    const nueva = { name: 'Otra', ownerUid: 'uid-x', goal: 0, alias: '', createdAt: T };
    await assertFails(google('uid-x', 'ajena@gmail.com').doc('cantinas/c4').set(nueva)); // no está en la lista
    await assertFails(google('uid-x', 'ajena@gmail.com').doc('creators/ajena@gmail.com').set({ addedAt: T }));
    await assertFails(owner().doc('creators/ajena@gmail.com').set({ addedAt: T })); // ni una organizadora desde la app
    await assertSucceeds(google('uid-sofi', 'sofi@gmail.com').doc('creators/sofi@gmail.com').get()); // ve si está habilitada
    await assertFails(google('uid-x', 'ajena@gmail.com').doc('creators/sofi@gmail.com').get()); // pero no la lista ajena
    await assertFails(google('uid-sofi', 'sofi@gmail.com').collection('creators').get());
  });
});

describe('pedidos', () => {
  it('se crean solo a nombre propio', async () => {
    await assertSucceeds(lucia().doc(P('orders/o2')).set(newOrder()));
    await assertFails(lucia().doc(P('orders/o3')).set(newOrder({ by: 'carla' })));
  });

  it('un pedido de mesa nace abierto y sin estados; sin cocina nace entregado', async () => {
    await assertFails(lucia().doc(P('orders/o2')).set(newOrder({ deliveredAt: T })));
    await assertFails(lucia().doc(P('orders/o2')).set(newOrder({ closedAt: T, closedBy: 'lucia' })));
    await assertFails(lucia().doc(P('orders/o2')).set(newOrder({ descuento: 100 })));
    await assertFails(lucia().doc(P('orders/o2')).set(newOrder({ mesa: null })));
    const bebida = { items: [cocaItem], total: 2000, kitchen: false };
    await assertFails(lucia().doc(P('orders/o2')).set(newOrder(bebida))); // sin marcarlo entregado
    await assertSucceeds(lucia().doc(P('orders/o2')).set(newOrder({ ...bebida, readyAt: T, deliveredAt: T, done: true })));
  });

  it('la venta directa en caja se cobra en el momento: nace cerrada', async () => {
    const caja = { lugar: 'caja', mesa: null, items: [cocaItem], total: 2000, kitchen: false, readyAt: T, deliveredAt: T, done: true };
    await assertSucceeds(lucia().doc(P('orders/k1')).set(newOrder({ ...caja, closedAt: T, closedBy: 'lucia' })));
    await assertFails(lucia().doc(P('orders/k2')).set(newOrder(caja))); // abierta no
    await assertFails(lucia().doc(P('orders/k3')).set(newOrder({ ...caja, closedAt: T, closedBy: 'carla' })));
  });

  it('un pedido para retirar lleva nombre y queda abierto hasta que se cobra', async () => {
    const retirar = { lugar: 'retirar', mesa: null, cliente: 'Juan' };
    await assertSucceeds(lucia().doc(P('orders/r1')).set(newOrder(retirar)));
    await assertFails(lucia().doc(P('orders/r2')).set(newOrder({ ...retirar, cliente: null })));
    await assertFails(lucia().doc(P('orders/r3')).set(newOrder({ ...retirar, closedAt: T, closedBy: 'lucia' })));
  });

  it('cocina empieza y termina, y cada estado se marca una sola vez', async () => {
    await assertSucceeds(carla().doc(P('orders/o1')).update({ prepAt: T + 1 }));
    await assertFails(carla().doc(P('orders/o1')).update({ prepAt: T + 2 }));
    await assertSucceeds(carla().doc(P('orders/o1')).update({ readyAt: T + 3 }));
    await assertSucceeds(lucia().doc(P('orders/o1')).update({ deliveredAt: T + 5, done: true }));
    await assertFails(lucia().doc(P('orders/o1')).update({ deliveredAt: T + 6 }));
  });

  it('entregado: queda quién lo entregó (a nombre propio) y a quién; los celulares viejos siguen andando', async () => {
    await assertSucceeds(lucia().doc(P('orders/e1')).set(newOrder()));
    await assertSucceeds(lucia().doc(P('orders/e2')).set(newOrder()));
    await assertSucceeds(lucia().doc(P('orders/e3')).set(newOrder()));
    await assertFails(lucia().doc(P('orders/e1')).update({ deliveredAt: T + 5, done: true, deliveredBy: 'carla', deliveredTo: 'mesa' })); // firma como otra persona
    await assertFails(lucia().doc(P('orders/e1')).update({ deliveredAt: T + 5, done: true, deliveredBy: 'lucia', deliveredTo: 'el vecino' }));
    await assertFails(lucia().doc(P('orders/e1')).update({ deliveredAt: T + 5, done: true, deliveredBy: 'lucia', deliveredTo: 'mesa', extra: 1 }));
    await assertSucceeds(lucia().doc(P('orders/e1')).update({ deliveredAt: T + 5, done: true, deliveredBy: 'lucia', deliveredTo: 'mesa' }));
    await assertFails(lucia().doc(P('orders/e1')).update({ deliveredAt: T + 6, done: true, deliveredBy: 'lucia', deliveredTo: 'mesa' })); // una sola vez
    await assertSucceeds(lucia().doc(P('orders/e2')).update({ deliveredAt: T + 5, done: true, deliveredBy: 'lucia' }));
    await assertSucceeds(lucia().doc(P('orders/e3')).update({ deliveredAt: T + 5, done: true })); // versión vieja
  });

  it('envío a domicilio: solo en encargues, con dirección y teléfono', async () => {
    const retirar = { lugar: 'retirar', mesa: null, cliente: 'Juan' };
    await assertSucceeds(lucia().doc(P('orders/v1')).set(newOrder({ ...retirar, envio: 'San Martín 123', tel: '343 501 8450' })));
    await assertFails(lucia().doc(P('orders/v2')).set(newOrder({ ...retirar, envio: '', tel: '343' })));
    await assertFails(lucia().doc(P('orders/v3')).set(newOrder({ ...retirar, envio: 'x'.repeat(121), tel: '343' })));
    await assertFails(lucia().doc(P('orders/v4')).set(newOrder({ ...retirar, envio: 'Calle 1', tel: '1'.repeat(26) })));
    await assertFails(lucia().doc(P('orders/v5')).set(newOrder({ envio: 'Calle 1', tel: '343' }))); // una mesa no lleva envío
    await assertFails(lucia().doc(P('orders/v6')).set(newOrder({ tel: '343' })));
  });

  it('cerrar la mesa: una sola vez y a nombre propio', async () => {
    await assertFails(lucia().doc(P('orders/o1')).update({ closedAt: T + 7, closedBy: 'caro' }));
    await assertSucceeds(lucia().doc(P('orders/o1')).update({ closedAt: T + 7, closedBy: 'lucia' }));
    await assertFails(caro().doc(P('orders/o1')).update({ closedAt: T + 8, closedBy: 'caro' }));
  });

  it('el total es un número entero razonable', async () => {
    await assertFails(lucia().doc(P('orders/t1')).set(newOrder({ total: 5500.5 })));
    await assertFails(lucia().doc(P('orders/t2')).set(newOrder({ total: -1 })));
    await assertFails(lucia().doc(P('orders/t3')).set(newOrder({ total: 1e9 })));
  });

  it('no se pueden cambiar ítems ni total', async () => {
    await assertFails(lucia().doc(P('orders/o1')).update({ total: 1 }));
    await assertFails(owner().doc(P('orders/o1')).update({ items: [] }));
  });

  it('anular: abierto y sin entregar, cualquiera; entregado o cobrado, solo caja', async () => {
    await assertFails(lucia().doc(P('orders/o1')).update(voidBy('carla'))); // firma como otra persona
    await assertSucceeds(carla().doc(P('orders/o1')).update(voidBy('carla')));

    await assertSucceeds(lucia().doc(P('orders/o2')).set(newOrder()));
    await assertSucceeds(lucia().doc(P('orders/o2')).update({ readyAt: T + 1 }));
    await assertSucceeds(lucia().doc(P('orders/o2')).update({ deliveredAt: T + 2, done: true }));
    await assertFails(lucia().doc(P('orders/o2')).update(voidBy('lucia', { done: true }))); // ya entregado
    await assertSucceeds(caro().doc(P('orders/o2')).update(voidBy('caro')));

    await assertSucceeds(lucia().doc(P('orders/o3')).set(newOrder()));
    await assertSucceeds(lucia().doc(P('orders/o3')).update({ closedAt: T + 3, closedBy: 'lucia' }));
    await assertFails(lucia().doc(P('orders/o3')).update({ voidedAt: T + 9, voidReason: 'x', voidedBy: 'lucia', done: true }));
    await assertFails(owner().doc(P('orders/o3')).update({ voidedAt: T + 9, voidReason: 'x', voidedBy: 'ana', done: true, closedAt: T + 99, closedBy: 'ana' }));
    await assertSucceeds(owner().doc(P('orders/o3')).update({ voidedAt: T + 9, voidReason: 'x', voidedBy: 'ana', done: true }));
  });

  it('nadie borra pedidos', async () => {
    await assertFails(owner().doc(P('orders/o1')).delete());
    await assertFails(lucia().doc(P('orders/o1')).delete());
  });
});

describe('menú', () => {
  it('el equipo no cambia precios pero avisa agotados; la caja edita la carta', async () => {
    await assertFails(lucia().doc(P('products/burger')).update({ price: 1 }));
    await assertFails(lucia().doc(P('products/nuevo')).set(product));
    await assertSucceeds(carla().doc(P('products/burger')).update({ out: true }));
    await assertSucceeds(caro().doc(P('products/burger')).update({ price: 6500 }));
    await assertSucceeds(caro().doc(P('products/nuevo')).set({ ...product, name: 'Nuevo' }));
    await assertFails(caro().doc(P('products/nuevo2')).set({ ...product, price: -1 }));
  });

  it('la organizadora edita y da de alta; nadie borra', async () => {
    await assertSucceeds(owner().doc(P('products/burger')).update({ price: 6000, stock: true }));
    await assertSucceeds(owner().doc(P('products/papas')).set({ ...product, name: 'Papas', station: 'directo' }));
    await assertFails(owner().doc(P('products/papas2')).set({ ...product, price: -5 }));
    await assertFails(owner().doc(P('products/papas3')).set({ ...product, station: 'afuera' }));
    await assertFails(owner().doc(P('products/burger')).delete());
  });

  it('la caja ordena la carta: el orden de las categorías (solo ese dato) y el lugar de cada producto', async () => {
    await assertSucceeds(caro().doc(`cantinas/${CID}`).update({ catOrder: ['Combos', 'Comida'] }));
    await assertSucceeds(owner().doc(`cantinas/${CID}`).update({ catOrder: ['Comida'] }));
    await assertFails(caro().doc(`cantinas/${CID}`).update({ catOrder: ['Combos'], alias: 'otro' }));
    await assertFails(caro().doc(`cantinas/${CID}`).update({ catOrder: 'Combos' }));
    await assertFails(lucia().doc(`cantinas/${CID}`).update({ catOrder: ['Combos'] }));
    await assertSucceeds(caro().doc(P('products/burger')).update({ orden: 2 }));
    await assertSucceeds(caro().doc(P('products/conlugar')).set({ ...product, name: 'Con lugar', orden: 0 }));
    await assertFails(caro().doc(P('products/burger')).update({ orden: 'primero' }));
    await assertFails(caro().doc(P('products/burger')).update({ orden: -1 }));
    await assertFails(lucia().doc(P('products/burger')).update({ orden: 0 }));
  });
});

describe('cobros', () => {
  it('la caja corrige cómo pagó: anula y vuelve a cobrar en una sola escritura (también de otro día)', async () => {
    const { received: _vuelto, ...mal } = newPayment({ by: 'caro', byName: 'Caro', jornada: '2026-12-04' });
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(P('payments/mal')).set({ ...mal, received: 10000 });
    });
    const db = caro();
    const b = db.batch();
    b.update(db.doc(P('payments/mal')), { voidedAt: T + 5, voidedBy: 'caro' });
    b.set(db.doc(P('payments/bien')), { ...mal, method: 'transferencia', at: T + 5 });
    await assertSucceeds(b.commit());
    // el mozo no puede corregir (anular es de la caja)
    const l = lucia();
    const b2 = l.batch();
    b2.update(l.doc(P('payments/bien')), { voidedAt: T + 6, voidedBy: 'lucia' });
    b2.set(l.doc(P('payments/bien2')), newPayment({ method: 'efectivo' }));
    await assertFails(b2.commit());
  });

  it('cada uno cobra a su nombre', async () => {
    await assertSucceeds(lucia().doc(P('payments/p2')).set(newPayment()));
    await assertFails(lucia().doc(P('payments/p3')).set(newPayment({ by: 'carla' })));
    await assertFails(lucia().doc(P('payments/p4')).set(newPayment({ received: 100 })));
    await assertFails(lucia().doc(P('payments/p5')).set(newPayment({ method: 'bitcoin' })));
    await assertFails(lucia().doc(P('payments/p6')).set(newPayment({ label: '' })));
  });

  it('la caja marca transferencias y MP como acreditadas (una vez, a su nombre); el efectivo no', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(P('payments/transf')).set(newPayment({ method: 'transferencia', received: null }));
    });
    await assertFails(lucia().doc(P('payments/transf')).update({ verifiedAt: T + 1, verifiedBy: 'lucia' }));
    await assertFails(caro().doc(P('payments/transf')).update({ verifiedAt: T + 1, verifiedBy: 'carla' }));
    await assertSucceeds(caro().doc(P('payments/transf')).update({ verifiedAt: T + 1, verifiedBy: 'caro' }));
    await assertFails(caro().doc(P('payments/transf')).update({ verifiedAt: T + 2, verifiedBy: 'caro' }));
    await assertFails(caro().doc(P('payments/pay1')).update({ verifiedAt: T + 1, verifiedBy: 'caro' })); // efectivo
  });

  it('el efectivo que cobra un mozo queda "a rendir"; solo en efectivo', async () => {
    await assertSucceeds(lucia().doc(P('payments/r1')).set(newPayment({ aRendir: true })));
    await assertFails(lucia().doc(P('payments/r2')).set(newPayment({ aRendir: false })));
    await assertFails(lucia().doc(P('payments/r3')).set(newPayment({ aRendir: true, method: 'transferencia', received: null })));
  });

  it('la caja confirma la rendición una sola vez; los demás no, y solo si estaba a rendir', async () => {
    await assertSucceeds(lucia().doc(P('payments/r1')).set(newPayment({ aRendir: true })));
    await assertFails(lucia().doc(P('payments/r1')).update({ rendidoAt: T + 1, rendidoBy: 'lucia' }));
    await assertFails(caro().doc(P('payments/r1')).update({ rendidoAt: T + 1, rendidoBy: 'carla' }));
    await assertSucceeds(caro().doc(P('payments/r1')).update({ rendidoAt: T + 1, rendidoBy: 'caro' }));
    await assertFails(caro().doc(P('payments/r1')).update({ rendidoAt: T + 2, rendidoBy: 'caro' })); // ya confirmado
    await assertFails(caro().doc(P('payments/pay1')).update({ rendidoAt: T + 1, rendidoBy: 'caro' })); // no era a rendir
  });

  it('venta de la Cantina (puesto cocina) con la caja apagada: pedido cerrado + cobro, con el efectivo a rendir', async () => {
    const caja = { lugar: 'caja', mesa: null, items: [cocaItem], total: 2000, kitchen: false, readyAt: T, deliveredAt: T, done: true, by: 'carla', byName: 'Carla', closedAt: T, closedBy: 'carla' };
    const pago = newPayment({ orderIds: ['k1'], lugar: 'caja', label: 'Venta C-1', amount: 2000, received: 2000, by: 'carla', byName: 'Carla', aRendir: true });
    await assertSucceeds(
      (async () => {
        const db = carla();
        const b = db.batch();
        b.set(db.doc(P('orders/k1')), newOrder({ ...caja, code: 'C-1', seq: 1 }));
        b.set(db.doc(P('payments/k1')), pago);
        await b.commit();
      })(),
    );
    await assertFails(caro().doc(P('payments/k1')).update({ rendidoAt: T + 1, rendidoBy: 'carla' })); // la caja confirma a su nombre
    await assertSucceeds(caro().doc(P('payments/k1')).update({ rendidoAt: T + 1, rendidoBy: 'caro' }));
  });

  it('lo de práctica solo se carga con el modo práctica prendido (no se pueden esconder ventas reales)', async () => {
    await assertFails(lucia().doc(P('orders/pr1')).set(newOrder({ practice: true })));
    await assertFails(lucia().doc(P('payments/pr1')).set(newPayment({ practice: true })));
    await assertSucceeds(owner().doc(`cantinas/${CID}`).update({ practice: true }));
    await assertSucceeds(lucia().doc(P('orders/pr1')).set(newOrder({ practice: true })));
    await assertSucceeds(lucia().doc(P('payments/pr1')).set(newPayment({ practice: true })));
    await assertFails(lucia().doc(P('orders/pr2')).set(newOrder({ practice: 'si' })));
    await assertSucceeds(lucia().doc(P('orders/re1')).set(newOrder())); // lo real se acepta siempre
  });

  it('un cobro no se modifica ni se borra; solo la caja lo anula', async () => {
    await assertFails(lucia().doc(P('payments/pay1')).update({ amount: 1 }));
    await assertFails(lucia().doc(P('payments/pay1')).update({ voidedAt: T + 1, voidedBy: 'lucia' }));
    await assertFails(owner().doc(P('payments/pay1')).delete());
    await assertSucceeds(caro().doc(P('payments/pay1')).update({ voidedAt: T + 1, voidedBy: 'caro' }));
  });
});

describe('toda la plata por la caja (modo por defecto)', () => {
  const cajaManda = async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      // una cantina vieja sin el campo: por defecto cobra la caja
      const { cobraCaja: _x, ...rest } = (await ctx.firestore().doc(`cantinas/${CID}`).get()).data()!;
      await ctx.firestore().doc(`cantinas/${CID}`).set(rest);
    });
  };
  const byCaro = { by: 'caro', byName: 'Caro' };
  /** Cobro sin algunos campos (la app nunca manda "received" en lo que no es efectivo). */
  const without = (data: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(Object.entries(data).filter(([k]) => !keys.includes(k)));

  it('la Cantina no puede vender con la caja mandando: ni el pedido cerrado ni el cobro', async () => {
    await cajaManda();
    const db = carla();
    const b = db.batch();
    b.set(db.doc(P('orders/k1')), newOrder({ lugar: 'caja', mesa: null, items: [cocaItem], total: 2000, kitchen: false, readyAt: T, deliveredAt: T, done: true, by: 'carla', byName: 'Carla', closedAt: T, closedBy: 'carla' }));
    b.set(db.doc(P('payments/k1')), newPayment({ orderIds: ['k1'], lugar: 'caja', amount: 2000, received: 2000, by: 'carla', byName: 'Carla', aRendir: true }));
    await assertFails(b.commit());
  });

  it('el mozo no cobra ni cierra la mesa; la caja sí', async () => {
    await cajaManda();
    await assertFails(lucia().doc(P('payments/m1')).set(newPayment()));
    await assertFails(lucia().doc(P('orders/o1')).update({ closedAt: T + 7, closedBy: 'lucia' }));
    const caja = { lugar: 'caja', mesa: null, items: [cocaItem], total: 2000, kitchen: false, readyAt: T, deliveredAt: T, done: true };
    await assertFails(lucia().doc(P('orders/k1')).set(newOrder({ ...caja, closedAt: T, closedBy: 'lucia' })));
    await assertSucceeds(caro().doc(P('payments/m2')).set(newPayment(byCaro)));
    await assertSucceeds(caro().doc(P('orders/o1')).update({ closedAt: T + 7, closedBy: 'caro' }));
  });

  it('mesa que vuelve a cobrarse tras anular un cobro: cobro nuevo sin reescribir closedAt; y anular pedido + cobro juntos', async () => {
    await cajaManda();
    const db = caro();
    const first = db.batch();
    first.set(db.doc(P('payments/m2')), newPayment(byCaro));
    first.update(db.doc(P('orders/o1')), { closedAt: T + 7, closedBy: 'caro' });
    await assertSucceeds(first.commit());
    await assertSucceeds(db.doc(P('payments/m2')).update({ voidedAt: T + 8, voidedBy: 'caro' })); // se cobró con el medio equivocado
    // volver a cobrar: solo se crea el cobro (el pedido ya estaba cerrado)
    const again = db.batch();
    again.set(db.doc(P('payments/m3')), without(newPayment({ ...byCaro, method: 'transferencia', at: T + 9 }), 'received'));
    await assertSucceeds(again.commit());
    // reescribir closedAt no se puede
    const rewrite = db.batch();
    rewrite.set(db.doc(P('payments/m4')), newPayment({ ...byCaro, at: T + 10 }));
    rewrite.update(db.doc(P('orders/o1')), { closedAt: T + 10, closedBy: 'caro' });
    await assertFails(rewrite.commit());
    // anular un pedido ya cobrado junto con su cobro (sin tocar closedAt)
    const both = db.batch();
    both.update(db.doc(P('orders/o1')), { voidedAt: T + 11, voidReason: 'error', voidedBy: 'caro', done: true });
    both.update(db.doc(P('payments/m3')), { voidedAt: T + 11, voidedBy: 'caro' });
    await assertSucceeds(both.commit());
  });

  it('el mozo pide la cuenta (una vez por pedido, con la mesa abierta)', async () => {
    await cajaManda();
    await assertSucceeds(lucia().doc(P('orders/o1')).update({ billAt: T + 1 }));
    await assertFails(lucia().doc(P('orders/o1')).update({ billAt: T + 2 }));
    await assertFails(stranger().doc(P('orders/o1')).update({ billAt: T + 1 }));
    await assertSucceeds(caro().doc(P('orders/o1')).update({ closedAt: T + 7, closedBy: 'caro' }));
    await assertSucceeds(lucia().doc(P('orders/o2')).set(newOrder()));
    await assertSucceeds(caro().doc(P('orders/o2')).update({ closedAt: T + 7, closedBy: 'caro' }));
    await assertFails(lucia().doc(P('orders/o2')).update({ billAt: T + 8 })); // ya cobrada
  });

  it('a cuenta: con nombre y teléfono; nunca con plata recibida', async () => {
    await cajaManda();
    const cuenta = without(newPayment({ ...byCaro, method: 'cuenta', deudor: 'Juan Pérez', tel: '1122334455' }), 'received');
    await assertSucceeds(caro().doc(P('payments/c1')).set(cuenta));
    await assertFails(caro().doc(P('payments/c2')).set(without(cuenta, 'deudor')));
    await assertFails(caro().doc(P('payments/c3')).set(without(cuenta, 'tel')));
    await assertFails(caro().doc(P('payments/c4')).set({ ...cuenta, received: 5500 }));
    await assertFails(lucia().doc(P('payments/c5')).set({ ...cuenta, by: 'lucia', byName: 'Lucía' }));
  });

  it('cobrar una deuda: solo la caja, y tiene que apuntar a un "a cuenta" que exista', async () => {
    await cajaManda();
    await assertSucceeds(caro().doc(P('payments/c1')).set(without(newPayment({ ...byCaro, method: 'cuenta', deudor: 'Juan', tel: '1122334455' }), 'received')));
    const cobro = newPayment({ ...byCaro, label: 'Deuda · Juan', amount: 2000, received: 2000, deuda: 'c1' });
    await assertSucceeds(caro().doc(P('payments/d1')).set(cobro));
    await assertFails(caro().doc(P('payments/d2')).set({ ...cobro, deuda: 'pay1' })); // pay1 es efectivo, no una deuda
    await assertFails(caro().doc(P('payments/d3')).set({ ...cobro, deuda: 'no-existe' }));
    await assertFails(caro().doc(P('payments/d4')).set(without({ ...cobro, method: 'cuenta', deudor: 'Juan', tel: '1122334455' }, 'received')));
  });
});

describe('coordinación', () => {
  it('coordinación manda los pedidos a cocina; el equipo no', async () => {
    await assertFails(lucia().doc(P('orders/o1')).update({ coordAt: T + 1 }));
    await assertSucceeds(coco().doc(P('orders/o1')).update({ coordAt: T + 1 }));
    await assertFails(coco().doc(P('orders/o1')).update({ coordAt: T + 2 }));
    await assertSucceeds(caro().doc(P('orders/o2')).set(newOrder({ by: 'caro', byName: 'Caro' })));
    await assertSucceeds(caro().doc(P('orders/o2')).update({ coordAt: T + 1 }));
  });

  it('lo que carga coordinación ya sale mandado; el mozo no puede saltearse coordinación', async () => {
    await assertSucceeds(coco().doc(P('orders/x1')).set(newOrder({ by: 'coco', byName: 'Coco', coordAt: T })));
    await assertFails(lucia().doc(P('orders/x2')).set(newOrder({ coordAt: T })));
  });

  it('coordinación no maneja la plata ni la carta', async () => {
    await assertFails(coco().collection(P('gastos')).get());
    await assertFails(coco().doc(P('products/burger')).update({ price: 1 }));
  });

  it('solo administración pone o saca "toda la plata por la caja" y "coordinación"', async () => {
    await assertFails(caro().doc(`cantinas/${CID}`).update({ cobraCaja: false }));
    await assertSucceeds(owner().doc(`cantinas/${CID}`).update({ cobraCaja: true, coordina: true }));
    await assertFails(owner().doc(`cantinas/${CID}`).update({ coordina: 'si' }));
  });
});

describe('caja: stock, faltantes y resumen del día', () => {
  const stock = { jornada: '2026-12-05', items: { burger: 40 }, updatedAt: T };
  const resumen = { jornada: '2026-12-05', vendido: 1000, cobrado: 1000, pedidos: 1, porProducto: [], porPersona: [], updatedAt: T };

  it('la caja carga el stock del día; el equipo lo ve', async () => {
    await assertFails(lucia().doc(P('stock/2026-12-05')).set(stock));
    await assertSucceeds(caro().doc(P('stock/2026-12-05')).set(stock));
    await assertSucceeds(lucia().doc(P('stock/2026-12-05')).get());
    await assertFails(caro().doc(P('stock/otra-cosa')).set({ ...stock, jornada: 'otra-cosa' }));
  });

  it('cualquiera avisa un faltante; la caja lo resuelve', async () => {
    const f = { text: 'Falta hielo', by: 'carla', byName: 'Carla', at: T, resolvedAt: null };
    await assertSucceeds(carla().doc(P('faltantes/f1')).set(f));
    await assertFails(carla().doc(P('faltantes/f2')).set({ ...f, by: 'lucia' }));
    await assertFails(lucia().doc(P('faltantes/f1')).update({ resolvedAt: T + 1, resolvedBy: 'lucia' }));
    await assertSucceeds(caro().doc(P('faltantes/f1')).update({ resolvedAt: T + 1, resolvedBy: 'caro' }));
    await assertFails(owner().doc(P('faltantes/f1')).delete());
  });

  it('los gastos los carga y los ve la caja; se anulan, no se borran', async () => {
    const g = { jornada: '2026-12-05', concepto: 'Hielo', monto: 3000, deCaja: true, by: 'caro', byName: 'Caro', at: T };
    await assertFails(lucia().doc(P('gastos/g1')).set({ ...g, by: 'lucia', byName: 'Lucía' }));
    await assertSucceeds(caro().doc(P('gastos/g1')).set(g));
    await assertFails(caro().doc(P('gastos/g2')).set({ ...g, by: 'ana' }));
    await assertFails(caro().doc(P('gastos/g3')).set({ ...g, monto: 0 }));
    await assertFails(lucia().collection(P('gastos')).get());
    await assertSucceeds(owner().collection(P('gastos')).get());
    await assertFails(caro().doc(P('gastos/g1')).update({ monto: 1 }));
    await assertSucceeds(caro().doc(P('gastos/g1')).update({ voidedAt: T + 1, voidedBy: 'caro' }));
    await assertFails(owner().doc(P('gastos/g1')).delete());
  });

  it('el resumen del día lo guarda y lo lee la caja', async () => {
    await assertFails(lucia().doc(P('resumenes/2026-12-05')).set(resumen));
    await assertSucceeds(caro().doc(P('resumenes/2026-12-05')).set(resumen));
    await assertFails(lucia().doc(P('resumenes/2026-12-05')).get());
    await assertSucceeds(owner().doc(P('resumenes/2026-12-05')).get());
    await assertFails(caro().doc(P('resumenes/2026-12-06')).set(resumen)); // la fecha tiene que coincidir
    await assertFails(caro().doc(P('resumenes/2026-12-05')).set({ ...resumen, otraCosa: 'x' }));
    await assertSucceeds(caro().doc(P('resumenes/2026-12-05')).set({ ...resumen, cobrosDeuda: 0, otrosDias: 4200 }));
  });
});

describe('equipo', () => {
  it('nadie se cambia el permiso a sí mismo', async () => {
    await assertFails(lucia().doc(P('staff/lucia')).update({ role: 'admin' }));
    await assertFails(caro().doc(P('staff/caro')).update({ role: 'admin' }));
    await assertFails(carla().doc(P('staff/nueva')).set({ name: 'X', role: 'admin', letter: 'X', active: true }));
  });

  it('la organizadora gestiona el equipo y los PIN', async () => {
    await assertSucceeds(owner().doc(P('staff/nico')).set({ name: 'Nico', role: 'equipo', letter: 'N', active: true }));
    await assertFails(owner().doc(P('staff/nico2')).set({ name: 'Nico', role: 'mozo', letter: 'N', active: true }));
    await assertSucceeds(owner().doc(P('staffSecrets/nico')).set({ pin: '4321' }));
    await assertFails(owner().doc(P('staffSecrets/nico')).set({ pin: '12' }));
    await assertSucceeds(owner().doc(P('members/dev-lucia')).delete()); // quitarle el acceso a un celular
  });

  it('registro de cortes: lo escribe el equipo, lo lee la organizadora', async () => {
    await assertSucceeds(lucia().collection(P('logs')).add({ by: 'lucia', kind: 'offline', at: T, ms: 42000, pending: 2 }));
    await assertFails(lucia().collection(P('logs')).add({ by: 'lucia', kind: 'offline', at: T, ms: 'mucho' }));
    await assertFails(lucia().collection(P('logs')).get());
    await assertSucceeds(owner().collection(P('logs')).get());
  });
});

describe('menú público para clientes', () => {
  const menu = { name: 'Cantina G1', whatsapp: '5491122334455', items: [{ id: 'burger', n: 'Hamburguesa', p: 5500, c: 'Comida', o: false }], updatedAt: T };

  it('lo publica la caja, con el nombre y el WhatsApp de la cantina; el equipo y los de afuera no', async () => {
    await assertFails(lucia().doc(`publicMenus/${CID}`).set(menu));
    await assertFails(stranger().doc(`publicMenus/${CID}`).set(menu));
    await assertSucceeds(caro().doc(`publicMenus/${CID}`).set(menu));
    await assertFails(caro().doc(`publicMenus/${CID}`).set({ ...menu, whatsapp: 'javascript:alert(1)' }));
    await assertFails(caro().doc(`publicMenus/${CID}`).set({ ...menu, whatsapp: '5491199999999' })); // otro número
    await assertFails(caro().doc(`publicMenus/${CID}`).set({ ...menu, name: 'Otra cantina' }));
    await assertFails(caro().doc('publicMenus/otra-cantina').set(menu));
  });

  it('el equipo activo cambia solo el WhatsApp de pedidos (cantina + menú público en el mismo lote)', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`publicMenus/${CID}`).set(menu);
    });
    const cambio = (db: ReturnType<typeof lucia>, wa: string, menuWa = wa) => {
      const b = db.batch();
      b.update(db.doc(`cantinas/${CID}`), { whatsapp: wa });
      b.update(db.doc(`publicMenus/${CID}`), { whatsapp: menuWa });
      return b.commit();
    };
    await assertSucceeds(cambio(carla(), '5493436337165')); // cocina / cantina
    await assertSucceeds(cambio(lucia(), '5493436337166'));
    await assertSucceeds(cambio(caro(), '')); // vaciarlo también vale
    // el menú público tiene que quedar igual que la cantina
    await assertFails(cambio(carla(), '5493436337165', '5491199999999'));
    // dígitos nada más, hasta 15
    await assertFails(cambio(carla(), 'abc'));
    await assertFails(cambio(carla(), '1234567890123456'));
    // no pueden tocar el menú público por su cuenta ni otros campos
    await assertFails(carla().doc(`publicMenus/${CID}`).update({ whatsapp: '5491199999999' }));
    await assertFails(carla().doc(`publicMenus/${CID}`).update({ name: 'Otra' }));
    await assertFails(carla().doc(`publicMenus/${CID}`).update({ items: [] }));
    // no se pueden cambiar otros datos de la cantina, ni junto con el WhatsApp
    await assertFails(carla().doc(`cantinas/${CID}`).update({ alias: 'mio' }));
    await assertFails(carla().doc(`cantinas/${CID}`).update({ whatsapp: '5493436337165', alias: 'mio' }));
    await assertFails(carla().doc(`cantinas/${CID}`).update({ cobraCaja: true }));
    // desactivados y de afuera, no
    await assertFails(cambio(pedro(), '5493436337165'));
    await assertFails(cambio(stranger(), '5493436337165'));
    await assertFails(stranger().doc(`cantinas/${CID}`).update({ whatsapp: '5493436337165' }));
  });

  it('si todavía no hay menú público, el equipo igual puede cambiar el WhatsApp de la cantina', async () => {
    await assertSucceeds(carla().doc(`cantinas/${CID}`).update({ whatsapp: '5493436337165' }));
    await assertFails(pedro().doc(`cantinas/${CID}`).update({ whatsapp: '5493436337165' }));
  });

  it('cualquiera lo lee con el link (sin login), pero nadie puede listar cantinas', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`publicMenus/${CID}`).set(menu);
    });
    await assertSucceeds(env.unauthenticatedContext().firestore().doc(`publicMenus/${CID}`).get());
    await assertFails(env.unauthenticatedContext().firestore().collection('publicMenus').get());
    await assertFails(caro().doc(`publicMenus/${CID}`).delete());
  });
});
