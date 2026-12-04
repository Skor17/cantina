// 1) Una jornada completa con tres celulares a la vez. La organizadora arma la cantina y atiende la caja;
// la moza abre una mesa, le suma pedidos, la cobra y la cierra; cocina prepara. Hay stock que se descuenta,
// un faltante, una venta directa en la caja (pagada por MP, que después se verifica), un pedido para
// retirar, un corte de señal (el pedido queda guardado, la app reabre sin conexión y al volver la señal
// llega a cocina una sola vez), un gasto y el cierre de caja con los reportes.
// 2) La carta se edita fácil (precio con un toque, subir precios por categoría, agregar y sacar productos,
// renombrar una categoría), un cliente pide desde el menú público por WhatsApp y el link carga el pedido en
// la caja. Al final, el modo práctica: lo de práctica no se mezcla con lo real.
import { expect, test, type Browser, type Page } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 1280, height: 800 };

async function newDevice(browser: Browser, viewport = PHONE): Promise<Page> {
  const context = await browser.newContext({ viewport });
  return context.newPage();
}

/** Capturas para revisar el diseño (test-results/pantallas). */
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/pantallas/${name}.png` });

async function waitForOfflineReady(page: Page) {
  // el service worker ya guardó la app: puede abrir sin señal
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return !!reg.active;
  });
}

async function pickPuesto(page: Page, puesto: 'Mozo/a' | 'Cocina' | 'Caja') {
  await expect(page.getByRole('heading', { name: '¿Dónde estás hoy?' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`${puesto} [A-ZÁÉÍÓÚ]`) }).click();
  // la primera vez en cada puesto se abre sola la ayuda
  const ayuda = page.getByRole('dialog', { name: /^Cómo se usa/ });
  await expect(ayuda).toBeVisible();
  await ayuda.getByRole('button', { name: 'Entendido' }).click();
  await expect(ayuda).toHaveCount(0);
}

/**
 * Habilita una cuenta para crear cantinas (en producción se hace en la consola de Firebase). El emulador acepta
 * escrituras de administrador con este encabezado, salteando las reglas.
 */
async function enableCreator(email: string) {
  const url = `http://127.0.0.1:8080/v1/projects/demo-cantina/databases/(default)/documents/creators/${encodeURIComponent(email)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { addedAt: { integerValue: String(Date.now()) } } }),
  });
  expect(res.ok).toBe(true);
}

/** Entra con Google en la ventana simulada del emulador. */
async function googleLogin(page: Page, email: string, displayName: string) {
  await expect(page.getByRole('button', { name: /Soy organizadora/ })).toBeVisible();
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: /Soy organizadora/ }).click();
  const popup = await popupPromise;
  // a veces el primer clic llega antes de que cargue el JS de la ventana
  await popup.waitForLoadState('load');
  const emailInput = popup.locator('#email-input');
  await expect(async () => {
    if (!(await emailInput.isVisible())) await popup.locator('#add-account-button').click({ timeout: 2000 });
    await expect(emailInput).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await emailInput.fill(email);
  await popup.locator('#display-name-input').fill(displayName);
  await popup.locator('#sign-in').click();
}

/** La organizadora (habilitada) entra con Google y crea la cantina con la carta de ejemplo. */
async function createCantina(browser: Browser, email: string, displayName: string, cantina: string): Promise<Page> {
  await enableCreator(email);
  const admin = await newDevice(browser, TABLET);
  await admin.goto('/');
  await googleLogin(admin, email, displayName);

  await expect(admin.getByRole('heading', { name: 'Crear la cantina' })).toBeVisible();
  await admin.getByLabel('Nombre de la cantina').fill(cantina);
  await expect(admin.getByLabel('Tu nombre')).toHaveValue(displayName.split(' ')[0]!);
  await admin.getByRole('button', { name: 'Crear cantina' }).click(); // con la carta de ejemplo
  await expect(admin.getByRole('heading', { name: '¿Dónde estás hoy?' })).toBeVisible();
  return admin;
}

/** Cada persona entra con SU link: la reconoce y le pide el PIN. */
async function joinWithPin(page: Page, link: string, name: string, pin: string) {
  await page.goto(link);
  await expect(page.getByRole('heading', { name: `Hola, ${name}` })).toBeVisible();
  if (name === 'Lucía') await shot(page, '01c-entrar-con-pin');
  for (const d of pin) await page.getByRole('button', { name: d, exact: true }).click();
}

/** La organizadora agrega a alguien; la hoja queda abierta con su link personal para mandárselo. */
async function addPerson(admin: Page, name: string, pin: string): Promise<string> {
  await admin.getByRole('button', { name: '+ Agregar persona' }).click();
  const nueva = admin.getByRole('dialog', { name: 'Nueva persona' });
  await nueva.getByLabel('Nombre', { exact: true }).fill(name);
  await nueva.getByLabel(/PIN/).fill(pin);
  await nueva.getByRole('button', { name: 'Guardar', exact: true }).click();
  const sheet = admin.getByRole('dialog', { name });
  await expect(sheet).toContainText(`Ahora mandale su link a ${name}`);
  const link = await sheet.getByLabel(`Link de ${name}`).inputValue();
  if (name === 'Lucía') await shot(admin, '01b-link-personal');
  expect(link).toMatch(/#\/unirse\/[^/]+\/[^/]+\/[a-z0-9-]+$/);
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(admin.getByRole('button', { name: new RegExp(`${name}.*PIN ${pin}`) })).toBeVisible();
  return link;
}

async function order(page: Page, products: string[], button: 'Enviar a cocina' | 'Agregar a la cuenta' = 'Enviar a cocina') {
  // "Pancho $1.500" (el producto), no la categoría "Panchos"
  for (const p of products) await page.getByRole('button', { name: new RegExp(p + ' \\$') }).first().click();
  await page.getByRole('button', { name: /Ver pedido/ }).click();
  await page.getByRole('button', { name: button }).click();
}

test('jornada completa: mesas, cocina, venta en caja, para retirar, stock, corte de señal y cierre', async ({ browser }) => {
  // ---------- la organizadora crea la cantina (entra con Google) ----------
  const admin = await createCantina(browser, 'ana@gmail.com', 'Ana Pérez', 'Cantina Test');
  await shot(admin, '01-puesto');
  await pickPuesto(admin, 'Caja');
  await expect(admin.getByRole('banner')).toContainText('Cantina Test');

  // ---------- equipo, link y stock ----------
  await admin.getByRole('button', { name: /Más/ }).click();
  await admin.getByRole('button', { name: 'Equipo', exact: true }).click();
  const linkLucia = await addPerson(admin, 'Lucía', '1111');
  const linkCarla = await addPerson(admin, 'Carla', '2222');
  expect(linkLucia).not.toBe(linkCarla); // cada una tiene el suyo

  await admin.getByRole('button', { name: 'Carta', exact: true }).click();
  await admin.getByRole('button', { name: /^Hamburguesa simple/ }).click();
  await admin.getByRole('dialog', { name: 'Editar producto' }).getByLabel(/Controlar cuánto hay/).check();
  await admin.getByRole('dialog', { name: 'Editar producto' }).getByRole('button', { name: 'Guardar', exact: true }).click();
  await admin.getByRole('button', { name: /Stock/ }).click();
  await admin.getByLabel('Cuánto hay de Hamburguesa simple').fill('3');
  await admin.getByLabel('Cuánto hay de Hamburguesa simple').press('Enter');
  await expect(admin.locator('main')).toContainText('quedan 3');

  // ---------- la moza y la cocina entran con el link + PIN ----------
  const moza = await newDevice(browser);
  await joinWithPin(moza, linkLucia, 'Lucía', '1111');
  await pickPuesto(moza, 'Mozo/a');
  const cocina = await newDevice(browser, TABLET);
  await joinWithPin(cocina, linkCarla, 'Carla', '2222');
  await expect(cocina.getByRole('button', { name: /Caja [A-Z]/ })).toHaveCount(0); // el equipo no ve el puesto de caja
  await pickPuesto(cocina, 'Cocina');

  // ---------- la moza abre la mesa 5 ----------
  await moza.getByRole('button', { name: '＋ Nueva mesa' }).click();
  await moza.getByLabel('Número de mesa').fill('5');
  await moza.getByRole('button', { name: /Elegir productos/ }).click();
  await moza.getByRole('button', { name: /Hamburguesa simple/ }).click();
  await moza.getByRole('button', { name: /Hamburguesa simple/ }).click();
  await moza.getByRole('button', { name: /Pepsi lata/ }).click();
  await shot(moza, '02-pedido');
  await moza.getByRole('button', { name: /Ver pedido/ }).click();
  await moza.getByRole('button', { name: 'Enviar a cocina' }).click();
  await expect(moza.getByRole('status')).toContainText('L-1 enviado a cocina (Mesa 5)');
  await expect(moza.getByRole('button', { name: /^Mesa 5/ })).toContainText('$12.000');

  // cocina: solo lo que hay que cocinar; la gaseosa la entrega la moza
  const t1 = cocina.locator('article', { hasText: 'L-1 · Mesa 5' });
  await expect(t1).toContainText('2× Hamburguesa simple');
  await expect(t1).toContainText('1× Pepsi lata (se entrega directo)');
  await shot(cocina, '03-cocina');
  await t1.getByRole('button', { name: 'Empezar' }).click();
  await t1.getByRole('button', { name: 'Listo ✔' }).click();

  // a la moza le avisa; lo entrega y le suma otro pedido a la mesa
  await expect(moza.getByText(/Mesa 5 · L-1 — LISTO/)).toBeVisible();
  await moza.getByRole('button', { name: 'Entregado' }).click();
  await moza.getByRole('button', { name: /^Mesa 5/ }).click();
  await moza.getByRole('button', { name: '＋ Agregar pedido' }).click();
  await expect(moza.getByRole('button', { name: /Hamburguesa simple/ })).toContainText('quedan 1'); // stock: había 3, van 2
  await order(moza, ['Papas cono']);
  await expect(moza.getByRole('status')).toContainText('L-2 enviado a cocina (Mesa 5)');
  await cocina.locator('article', { hasText: 'L-2 · Mesa 5' }).getByRole('button', { name: 'Listo ✔' }).click();

  // ---------- cobrar y cerrar la mesa 5 ----------
  await moza.getByRole('button', { name: /^Mesa 5/ }).click();
  const cuenta = moza.locator('main, div').filter({ hasText: 'Cuenta' }).last();
  await expect(cuenta).toContainText('2× Hamburguesa simple');
  await expect(cuenta).toContainText('$16.000');
  await shot(moza, '04-mesa');
  await moza.getByRole('button', { name: /Cobrar \$16\.000 y cerrar/ }).click();
  const pay = moza.getByRole('dialog', { name: 'Cobrar Mesa 5' });
  await pay.getByRole('button', { name: '$20.000' }).click();
  await expect(pay).toContainText('Vuelto: $4.000');
  await shot(moza, '05-cobro');
  await pay.getByRole('button', { name: 'Cobrar y cerrar Mesa 5' }).click();
  await expect(moza.getByRole('status')).toContainText('Mesa 5 cerrada: $16.000 (efectivo) · vuelto $4.000');
  await expect(moza.getByRole('button', { name: /^Mesa 5/ })).toHaveCount(0);
  await moza.getByRole('button', { name: /Mi caja/ }).click();
  await expect(moza.locator('main')).toContainText('Efectivo para rendir en caja: $16.000');
  await moza.getByRole('button', { name: /🍽️ Mesas/ }).click();

  // ---------- cocina avisa un faltante; la caja lo ve ----------
  await cocina.getByRole('button', { name: '📝 Avisar faltante' }).click();
  await cocina.getByRole('dialog', { name: '¿Qué falta?' }).getByRole('button', { name: 'Hielo' }).click();
  await expect(admin.locator('main')).toContainText('Hielo');
  await shot(admin, '06-stock');
  await admin.getByRole('button', { name: 'Resuelto' }).click();
  await expect(admin.locator('main')).not.toContainText('Hielo');

  // ---------- venta directa en la caja: una gaseosa, sin mesa ----------
  await admin.getByRole('button', { name: /🛒 Vender/ }).click();
  await admin.getByRole('button', { name: /Pepsi lata \$/ }).first().click();
  await admin.getByRole('button', { name: /Seguir ›/ }).click();
  const venta = admin.getByRole('dialog', { name: 'Venta' });
  await venta.getByRole('button', { name: /Mercado Pago/ }).click();
  await venta.getByRole('button', { name: 'Cobrar $2.000' }).click();
  await expect(admin.getByRole('status')).toContainText('Venta A-1: $2.000');

  // ---------- pedido por WhatsApp para retirar: a nombre de Juan, paga al retirar ----------
  await admin.getByRole('button', { name: /Pancho \$/ }).first().click();
  await admin.getByRole('button', { name: /Seguir ›/ }).click();
  await venta.getByRole('tab', { name: '📲 Para retirar' }).click();
  await venta.getByLabel('Nombre del cliente').fill('Juan');
  await venta.getByRole('button', { name: /Guardar pedido para retirar/ }).click();
  await expect(admin.getByRole('status')).toContainText('A-2 enviado a cocina (Juan)');
  const tJuan = cocina.locator('article', { hasText: 'A-2 · Para retirar · Juan' });
  await tJuan.getByRole('button', { name: 'Listo ✔' }).click();
  const retirar = admin.locator('section', { hasText: 'Para retirar (' });
  await expect(retirar).toContainText('✅ listo');
  await expect(retirar.getByRole('button', { name: '📲 Avisar' })).toBeVisible();
  await expect(retirar).toContainText('paga al retirar');
  await retirar.scrollIntoViewIfNeeded();
  await shot(admin, '07-para-retirar');
  await retirar.getByRole('button', { name: 'Cobrar' }).click();
  await admin.getByRole('button', { name: /Cobrar \$1\.500 y cerrar/ }).click();
  await admin.getByRole('dialog', { name: 'Cobrar Para retirar · Juan' }).getByRole('button', { name: 'Cobrar y cerrar Para retirar · Juan' }).click();
  await expect(admin.getByRole('status')).toContainText('Para retirar · Juan cerrada: $1.500 (efectivo)');
  await expect(retirar).toContainText('pagado');
  await retirar.getByRole('button', { name: 'Entregado' }).click();
  await expect(admin.locator('section', { hasText: 'Para retirar (' })).toHaveCount(0);

  // ---------- se corta la señal de la moza ----------
  await waitForOfflineReady(moza);
  await moza.context().setOffline(true);
  await expect(moza.getByRole('banner')).toContainText('Sin señal');
  await moza.getByRole('button', { name: '＋ Nueva mesa' }).click();
  await moza.getByLabel('Número de mesa').fill('7');
  await moza.getByRole('button', { name: /Elegir productos/ }).click();
  await order(moza, ['Pancho', 'Pepsi lata']);
  await expect(moza.getByRole('status')).toContainText('L-3 guardado en el celular');
  await expect(moza.getByRole('button', { name: /^Mesa 7/ })).toBeVisible();

  // la app se cierra y se vuelve a abrir SIN señal: abre igual y la mesa sigue ahí
  await moza.reload();
  await expect(moza.getByRole('banner')).toContainText('Sin señal · 1 sin subir');
  await expect(moza.getByRole('button', { name: /^Mesa 7/ })).toContainText('$3.500');
  await shot(moza, '08-sin-senal');

  // cocina todavía no lo tiene (no hay forma de que llegue sin internet)
  await cocina.waitForTimeout(2000);
  await expect(cocina.locator('article', { hasText: 'L-3' })).toHaveCount(0);

  // vuelve la señal: llega solo, una sola vez
  await moza.context().setOffline(false);
  await expect(cocina.locator('article', { hasText: 'L-3 · Mesa 7' })).toHaveCount(1, { timeout: 45_000 });
  await expect(moza.getByRole('banner')).toContainText('En línea', { timeout: 45_000 });

  // ---------- la caja ve el día y cierra ----------
  await admin.getByRole('button', { name: /💰 Hoy/ }).click();
  const main = admin.locator('main');
  await expect(main).toContainText('$19.500'); // cobrado: mesa 5 + gaseosa en caja + pedido de Juan
  await expect(main).toContainText('Mesas y pedidos sin cobrar (1)');
  await expect(admin.locator('tr', { hasText: 'Lucía' })).toContainText('$16.000'); // efectivo a rendir
  await expect(main).toContainText('2× Hamburguesa simple');

  // la gaseosa se pagó por Mercado Pago: la caja mira la app de MP y la marca como que llegó
  await expect(main).toContainText('Transferencias y MP por verificar (1)');
  await admin.getByRole('button', { name: 'Llegó ✓' }).click();
  await expect(main).not.toContainText('por verificar');
  await expect(main).toContainText('✓ llegó');

  // se compró hielo con plata de la caja
  await admin.getByRole('button', { name: '+ Anotar un gasto' }).click();
  const gasto = admin.getByRole('dialog', { name: 'Anotar un gasto' });
  await gasto.getByRole('button', { name: 'Hielo', exact: true }).click();
  await gasto.getByLabel('¿Cuánto salió?').fill('3000');
  await gasto.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(admin.getByRole('status')).toContainText('Gasto anotado: Hielo $3.000');
  await expect(main).toContainText('gastos $3.000 · ganancia $16.500');
  await shot(admin, '09-caja');

  await admin.getByRole('button', { name: /Cerrar la caja del día/ }).click();
  const cierre = admin.getByRole('dialog', { name: 'Cerrar la caja' });
  await expect(cierre).toContainText('Queda 1 mesa o pedido sin cobrar');
  await expect(cierre).not.toContainText('sin verificar');
  await cierre.getByPlaceholder('$0').fill('5000');
  await expect(cierre).toContainText('Gastos pagados con la caja');
  await expect(cierre).toContainText('Tendría que haber en la caja$19.500'); // 5.000 + 17.500 en efectivo − 3.000 del hielo
  await cierre.getByPlaceholder('Contá la plata de la caja').fill('19500');
  await expect(cierre).toContainText('Cierra justo ✔');
  await expect(cierre).toContainText('Ganancia del día: $16.500');
  await cierre.getByRole('button', { name: 'Guardar cierre' }).click();
  await expect(admin.getByRole('status')).toContainText('Caja cerrada: $19.500 cobrados · cierra justo');

  // ---------- reportes ----------
  await admin.getByRole('button', { name: /Más/ }).click();
  await admin.getByRole('button', { name: 'Reportes', exact: true }).click();
  await admin.getByRole('tab', { name: 'Hoy' }).click();
  await expect(main).toContainText('$19.500');
  await expect(main).toContainText('$16.500'); // ganancia
  await expect(admin.getByRole('figure', { name: /Productos/ })).toContainText('Hamburguesa simple');
  await shot(admin, '10-reportes');
});

test('carta fácil de cambiar, menú para clientes, pedido por WhatsApp y modo práctica', async ({ browser }) => {
  const admin = await createCantina(browser, 'bea@gmail.com', 'Bea Gómez', 'Cantina Dos');
  await pickPuesto(admin, 'Caja');
  const main = admin.locator('main');
  const status = admin.getByRole('status');
  await admin.getByRole('button', { name: /Más/ }).click();
  await admin.getByRole('button', { name: 'Carta', exact: true }).click();

  // el precio se cambia tocándolo
  await admin.getByRole('button', { name: /^Precio de Pancho:/ }).click();
  await admin.getByLabel('Nuevo precio de Pancho').fill('1800');
  await admin.getByLabel('Nuevo precio de Pancho').press('Enter');
  await expect(status).toContainText('Pancho: $1.800');
  await expect(admin.getByRole('button', { name: /^Precio de Pancho:/ })).toHaveText('$1.800');

  // subir 10 % las gaseosas, redondeando a $100, con vista previa
  await admin.getByRole('button', { name: 'Cambiar precios' }).click();
  const precios = admin.getByRole('dialog', { name: 'Cambiar precios' });
  await precios.getByLabel('¿Qué precios?').selectOption('Gaseosas');
  await expect(precios).toContainText('Así quedan (9 productos)');
  await expect(precios).toContainText('Pepsi 500 ml$2.000 → $2.200'); // en el orden de la carta
  admin.once('dialog', (d) => void d.accept());
  await precios.getByRole('button', { name: 'Aplicar' }).click();
  await expect(status).toContainText('9 precios actualizados');
  await expect(admin.getByRole('button', { name: /^Precio de Pepsi lata:/ })).toHaveText('$2.200');

  // agregar un producto en una categoría
  const aguas = admin.locator('section', { has: admin.getByRole('heading', { name: 'Aguas y jugos' }) });
  await aguas.getByRole('button', { name: '+ Agregar acá' }).click();
  const nuevo = admin.getByRole('dialog', { name: 'Nuevo producto' });
  await nuevo.getByLabel('Nombre', { exact: true }).fill('Limonada');
  await nuevo.getByLabel('Precio', { exact: true }).fill('2500');
  await expect(nuevo.getByLabel('Categoría')).toHaveValue('Aguas y jugos');
  await nuevo.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(status).toContainText('"Limonada" agregado a la carta');
  await expect(aguas).toContainText('Limonada');

  // sacar un producto de la carta (y se puede volver a poner)
  await admin.getByRole('button', { name: /^Papas cono/ }).click();
  await admin.getByRole('dialog', { name: 'Editar producto' }).getByRole('button', { name: 'Sacar de la carta' }).click();
  await expect(status).toContainText('"Papas cono" salió de la carta');
  await expect(main).toContainText('Sacados de la carta');
  await expect(main).toContainText('Papas cono · $4.000');
  await expect(admin.getByRole('button', { name: 'Volver a poner' })).toBeVisible();

  // renombrar una categoría
  admin.once('dialog', (d) => void d.accept('Dulces'));
  await admin.locator('section', { has: admin.getByRole('heading', { name: 'Postres' }) }).getByRole('button', { name: '✏️ Renombrar' }).click();
  await expect(admin.getByRole('heading', { name: 'Dulces' })).toBeVisible();
  await expect(admin.getByRole('heading', { name: 'Postres' })).toHaveCount(0);
  await shot(admin, '11-carta');

  // el WhatsApp de pedidos y el link del menú para clientes
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await admin.getByLabel(/WhatsApp donde reciben pedidos/).fill('11 2233 4455');
  await expect(main).toContainText('Se va a usar: +5491122334455');
  await admin.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(status).toContainText('Ajustes guardados');
  const menuUrl = await admin.locator('input[readonly]').inputValue();
  expect(menuUrl).toMatch(/#\/menu\//);
  await expect(admin.getByRole('img', { name: 'QR del menú para clientes' })).toBeVisible();

  // ---------- un cliente abre el menú (sin cuenta ni app) y pide por WhatsApp ----------
  const cliente = await newDevice(browser);
  await cliente.route('https://wa.me/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>WhatsApp</h1>' }));
  await cliente.goto(menuUrl);
  await expect(cliente.getByRole('heading', { name: 'Cantina Dos' })).toBeVisible({ timeout: 20_000 });
  // la caja publica la carta sola: ve los cambios
  await expect(cliente.getByRole('button', { name: 'Agregar Limonada' })).toBeVisible({ timeout: 20_000 });
  await expect(cliente.locator('body')).not.toContainText('Papas cono');
  await expect(cliente.getByRole('heading', { name: 'Dulces' })).toBeVisible();
  await cliente.getByRole('button', { name: 'Agregar Pancho', exact: true }).click();
  await cliente.getByRole('button', { name: 'Agregar Pancho', exact: true }).click();
  await cliente.getByRole('button', { name: 'Agregar Limonada', exact: true }).click();
  await cliente.getByLabel('Tu nombre').fill('María');
  await expect(cliente.getByRole('button', { name: /Pedir por WhatsApp/ })).toContainText('$6.100');
  await shot(cliente, '12-menu-clientes');
  await cliente.getByRole('button', { name: /Pedir por WhatsApp/ }).click();
  await cliente.waitForURL(/wa\.me/);
  const wa = new URL(cliente.url());
  expect(wa.pathname).toBe('/5491122334455');
  const texto = wa.searchParams.get('text') ?? '';
  expect(texto).toContain('• 2× Pancho ($3.600)');
  expect(texto).toContain('• 1× Limonada ($2.500)');
  expect(texto).toContain('A nombre de: María');
  const pedidoLink = /http\S+#\/pedido\/\S+/.exec(texto)?.[0];
  expect(pedidoLink).toBeTruthy();

  // ---------- en la caja, el link del mensaje carga el pedido solo ----------
  await admin.goto(pedidoLink!);
  const venta = admin.getByRole('dialog', { name: 'Venta' });
  await expect(venta).toBeVisible();
  await expect(venta.getByRole('tab', { name: '📲 Para retirar' })).toHaveAttribute('aria-selected', 'true');
  await expect(venta.getByLabel('Nombre del cliente')).toHaveValue('María');
  await shot(admin, '13-pedido-whatsapp');
  await venta.getByRole('button', { name: 'Guardar pedido para retirar · $6.100' }).click();
  await expect(status).toContainText('enviado a cocina (María)');
  await expect(admin.locator('section', { hasText: 'Para retirar (' })).toContainText('María');

  // en iPhone el link abre Safari (no la app): se copia el mensaje y se pega. Si se repite, avisa.
  await admin.getByRole('button', { name: '📋 Pegar pedido de WhatsApp' }).click();
  const pegar = admin.getByRole('dialog', { name: 'Pegar pedido de WhatsApp' });
  await pegar.getByLabel('Mensaje del cliente').fill('hola, ¿tienen panchos?');
  await expect(pegar).toContainText('No encuentro el pedido en ese texto');
  await pegar.getByLabel('Mensaje del cliente').fill(texto);
  await pegar.getByRole('button', { name: 'Cargar el pedido de María' }).click();
  await expect(status).toContainText('ya se había cargado');
  await expect(venta.getByLabel('Nombre del cliente')).toHaveValue('María');
  // mismo nombre que un pedido sin cobrar: pregunta si es la misma persona (acá sí)
  let pregunta = '';
  admin.once('dialog', (d) => {
    pregunta = d.message();
    void d.accept();
  });
  await venta.getByRole('button', { name: 'Guardar pedido para retirar · $6.100' }).click();
  await expect(status).toContainText('enviado a cocina (María)');
  expect(pregunta).toContain('Ya hay un pedido sin cobrar a nombre de María');

  // el mismo link abierto en otro celular (sin la app de esta cantina) no carga nada
  const otro = await newDevice(browser);
  await otro.goto(pedidoLink!);
  await expect(otro.getByText(/Abrilo en el celular de la caja/)).toBeVisible();

  // en iPhone la app instalada no comparte la sesión con Safari (donde abren los links): se pega el link
  await admin.getByRole('button', { name: /Más/ }).click();
  await admin.getByRole('button', { name: 'Equipo', exact: true }).click();
  const linkNico = await addPerson(admin, 'Nico', '3333');
  await otro.getByRole('button', { name: 'Entendido' }).click();
  await otro.getByLabel('Link de invitación').fill('hola');
  await expect(otro.locator('main')).toContainText('Ese no parece tu link para entrar');
  await otro.getByLabel('Link de invitación').fill(`¡Hola Nico! Abrí tu link: ${linkNico}`);
  await expect(otro.getByRole('heading', { name: 'Hola, Nico' })).toBeVisible();
  for (const d of '3339') await otro.getByRole('button', { name: d, exact: true }).click(); // PIN equivocado
  await expect(otro.locator('main')).toContainText('PIN incorrecto');
  for (const d of '3333') await otro.getByRole('button', { name: d, exact: true }).click();
  await expect(otro.getByRole('heading', { name: '¿Dónde estás hoy?' })).toBeVisible();

  // ---------- modo práctica: se aprende sin ensuciar las ventas ----------
  await admin.getByRole('button', { name: /Más/ }).click();
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  admin.once('dialog', (d) => void d.accept());
  await admin.getByRole('button', { name: /Prender el modo práctica/ }).click();
  await expect(admin.getByText(/MODO PRÁCTICA/)).toBeVisible();

  await admin.getByRole('button', { name: /🛒 Vender/ }).click();
  await expect(admin.locator('section', { hasText: 'Para retirar (' })).toHaveCount(0); // lo real no se ve en práctica
  await admin.getByRole('button', { name: /Pepsi lata \$/ }).first().click();
  await admin.getByRole('button', { name: /Seguir ›/ }).click();
  await venta.getByRole('button', { name: /Mercado Pago/ }).click();
  await venta.getByRole('button', { name: 'Cobrar $2.200' }).click();
  await expect(status).toContainText('$2.200');

  // la caja de práctica funciona igual (para aprender a cerrar), pero el cierre no se guarda
  await admin.getByRole('button', { name: /💰 Hoy/ }).click();
  await expect(main).toContainText('$2.200');
  await expect(main).toContainText('Transferencias y MP por verificar (1)');
  await expect(main).toContainText('Mesas y pedidos sin cobrar (0)');
  await shot(admin, '14-practica');
  await admin.getByRole('button', { name: /Cerrar la caja del día/ }).click();
  const cierre = admin.getByRole('dialog', { name: 'Cerrar la caja' });
  await cierre.getByPlaceholder('Contá la plata de la caja').fill('0');
  await cierre.getByRole('button', { name: 'Guardar cierre' }).click();
  await expect(status).toContainText('Como es práctica, no se guardó nada');

  // se apaga: vuelve lo real y la venta de práctica no aparece por ningún lado
  await admin.getByRole('button', { name: /Más/ }).click();
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  admin.once('dialog', (d) => void d.accept());
  await admin.getByRole('button', { name: 'Apagar el modo práctica' }).click();
  await expect(admin.getByText(/MODO PRÁCTICA/)).toHaveCount(0);
  await admin.getByRole('button', { name: /💰 Hoy/ }).click();
  await expect(main).toContainText('Mesas y pedidos sin cobrar (1)');
  await expect(main).not.toContainText('por verificar');
  await expect(main).not.toContainText('$2.200');
});

test('una cuenta de Google no habilitada no puede crear una cantina', async ({ browser }) => {
  const page = await newDevice(browser);
  await page.goto('/');
  await googleLogin(page, 'ajena@gmail.com', 'Alguien Ajeno');
  await expect(page.locator('main')).toContainText('Tu cuenta (ajena@gmail.com) no está habilitada para crear una cantina');
  await expect(page.getByRole('heading', { name: 'Crear la cantina' })).toHaveCount(0);
  await shot(page, '15-cuenta-no-habilitada');
  await page.getByRole('button', { name: 'Usar otra cuenta' }).click();
  await expect(page.getByRole('button', { name: /Soy organizadora/ })).toBeVisible();
});
