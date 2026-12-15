// 1) Una jornada completa con tres celulares a la vez. La organizadora arma la cantina y atiende la caja;
// la moza abre una mesa, le suma pedidos y pide la cuenta (toda la plata entra por la caja); cocina prepara.
// Hay stock que se descuenta, un faltante, una venta directa en la caja (por transferencia, que después se
// verifica), un encargue que queda "a cuenta" y se cobra después en Anotados, un corte de señal (el pedido
// queda guardado, la app reabre sin conexión y al volver la señal llega a cocina una sola vez), un gasto,
// el cierre de caja con el control (vendido = plata) y los reportes. Al final, con Coordinación prendida,
// la comida espera a que Coordinación la mande a cocina.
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

type PuestoName = 'Mozo/a' | 'Cocina / Cantina' | 'Caja' | 'Coordinación';
const escape = (t: string) => t.replace(/[()/]/g, '\\$&');

async function pickPuesto(page: Page, puesto: PuestoName) {
  await expect(page.getByRole('heading', { name: '¿Dónde estás hoy?' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`${escape(puesto)} [A-ZÁÉÍÓÚ]`) }).click();
  // la primera vez en cada puesto se abre sola la ayuda
  const ayuda = page.getByRole('dialog', { name: /^Cómo se usa/ });
  await expect(ayuda).toBeVisible();
  await ayuda.getByRole('button', { name: 'Entendido' }).click();
  await expect(ayuda).toHaveCount(0);
}

/** Pestaña de abajo (Mesas, Vender, Hoy, Anotados, Stock, Más…). */
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name: new RegExp(`^${name}`) }).click();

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

async function order(page: Page, products: string[], button: 'Enviar a cocina' | 'Enviar a Coordinación' | 'Agregar a la cuenta' = 'Enviar a cocina') {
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
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Equipo', exact: true }).click();
  const linkLucia = await addPerson(admin, 'Lucía', '1111');
  const linkCarla = await addPerson(admin, 'Carla', '2222');
  expect(linkLucia).not.toBe(linkCarla); // cada una tiene el suyo

  // las cantinas nuevas arrancan con la caja apagada (los mozos cobran); acá se prende "Toda la plata entra por la caja"
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await admin.getByLabel(/Toda la plata entra por la caja/).check();
  await admin.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(admin.getByRole('status')).toContainText('Ajustes guardados');

  await admin.getByRole('button', { name: 'Carta', exact: true }).click();
  await admin.getByRole('button', { name: /^Hamburguesa simple/ }).click();
  await admin.getByRole('dialog', { name: 'Editar producto' }).getByLabel(/Controlar cuánto hay/).check();
  await admin.getByRole('dialog', { name: 'Editar producto' }).getByRole('button', { name: 'Guardar', exact: true }).click();
  await tab(admin, 'Stock');
  await admin.getByLabel('Cuánto hay de Hamburguesa simple').fill('3');
  await admin.getByLabel('Cuánto hay de Hamburguesa simple').press('Enter');
  await expect(admin.locator('main')).toContainText('quedan 3');

  // ---------- la moza y la cocina entran con el link + PIN ----------
  const moza = await newDevice(browser);
  await joinWithPin(moza, linkLucia, 'Lucía', '1111');
  await pickPuesto(moza, 'Mozo/a');
  const cocina = await newDevice(browser, TABLET);
  await joinWithPin(cocina, linkCarla, 'Carla', '2222');
  await expect(cocina.getByRole('button', { name: /💰 Caja/ })).toHaveCount(0); // el equipo no ve el puesto de caja
  await pickPuesto(cocina, 'Cocina / Cantina');
  await expect(cocina.getByRole('navigation')).toHaveCount(0); // con la caja cobrando todo, la cocina solo ve la Cocina (sin Cantina)

  // ---------- la moza abre la mesa 5 ----------
  await moza.getByRole('button', { name: '＋ Nueva mesa' }).click();
  await moza.getByLabel('Número de mesa').fill('5');
  await moza.getByRole('button', { name: /Elegir productos/ }).click();
  // tocar un producto lo marca; tocarlo de nuevo lo desmarca. Las cantidades se cambian en "Ver pedido".
  await moza.getByRole('button', { name: /Pizza común Salsa/ }).click();
  await moza.getByRole('button', { name: /Pizza común Salsa/ }).click();
  await expect(moza.getByRole('button', { name: /Ver pedido/ })).toHaveCount(0);
  await moza.getByRole('button', { name: /Hamburguesa simple/ }).click();
  await moza.getByRole('button', { name: /Pepsi lata/ }).click();
  await shot(moza, '02-pedido');
  await moza.getByRole('button', { name: /Ver pedido/ }).click();
  await moza.getByRole('button', { name: 'Agregar uno de Hamburguesa simple' }).click();
  await moza.getByRole('button', { name: 'Enviar a cocina' }).click();
  await expect(moza.getByRole('status')).toContainText('L-1 enviado a cocina (Mesa 5)');
  await expect(moza.getByRole('button', { name: /^Mesa 5/ })).toContainText('$13.700');

  // cocina: solo lo que hay que cocinar; la gaseosa la entrega la moza
  const t1 = cocina.locator('article', { hasText: 'L-1 · Mesa 5' });
  await expect(t1).toContainText('2× Hamburguesa simple');
  await expect(t1).toContainText('1× Pepsi lata (se entrega directo)');
  await shot(cocina, '03-cocina');
  await t1.getByRole('button', { name: 'Empezar' }).click();
  await t1.getByRole('button', { name: 'Listo ✔' }).click();

  // a la moza le avisa; lo entrega y le suma otro pedido a la mesa
  await expect(moza.getByText(/Mesa 5 · L-1 — LISTO/)).toBeVisible();
  await moza.getByRole('button', { name: 'Entregado en la mesa' }).click();
  await moza.getByRole('button', { name: /^Mesa 5/ }).click();
  await moza.getByRole('button', { name: '＋ Agregar pedido' }).click();
  await expect(moza.getByRole('button', { name: /Hamburguesa simple/ })).toContainText('quedan 1'); // stock: había 3, van 2
  await order(moza, ['Papas cono']);
  await expect(moza.getByRole('status')).toContainText('L-2 enviado a cocina (Mesa 5)');
  await cocina.locator('article', { hasText: 'L-2 · Mesa 5' }).getByRole('button', { name: 'Listo ✔' }).click();

  // ---------- la moza pide la cuenta; la caja cobra (los mozos no manejan plata) ----------
  await moza.getByRole('button', { name: /^Mesa 5/ }).click();
  const cuenta = moza.locator('body');
  await expect(cuenta).toContainText('2× Hamburguesa simple');
  await expect(cuenta).toContainText('$17.700');
  await expect(moza.getByRole('button', { name: /Cobrar/ })).toHaveCount(0);
  await shot(moza, '04-mesa');
  await moza.getByRole('button', { name: '🧾 Pedir la cuenta ($17.700)' }).click();
  await expect(moza.locator('body')).toContainText('Cuenta pedida a las');
  await moza.getByRole('button', { name: 'Volver' }).first().click();
  await expect(moza.getByRole('button', { name: /^Mesa 5/ })).toContainText('Pidió la cuenta');

  await tab(admin, 'Mesas');
  await expect(admin.getByRole('status')).toContainText('Piden la cuenta: Mesa 5');
  await admin.getByRole('button', { name: /Mesa 5/ }).first().click();
  await admin.getByRole('button', { name: /Cobrar \$17\.700 y cerrar/ }).click();
  const pay = admin.getByRole('dialog', { name: 'Cobrar Mesa 5' });
  await pay.getByRole('button', { name: '$20.000' }).click();
  await expect(pay).toContainText('Vuelto: $2.300');
  await shot(admin, '05-cobro');
  await pay.getByRole('button', { name: 'Cobrar y cerrar Mesa 5' }).click();
  await expect(admin.getByRole('status')).toContainText('Mesa 5 cerrada: $17.700 (efectivo) · vuelto $2.300');
  await expect(moza.getByRole('button', { name: /^Mesa 5/ })).toHaveCount(0);
  await tab(moza, 'Mis mesas');
  await expect(moza.locator('main')).toContainText('Cobrada ✔');
  await tab(moza, 'Mesas');

  // ---------- cocina avisa un faltante; la caja lo ve ----------
  await tab(admin, 'Stock');
  await cocina.getByRole('button', { name: '📝 Avisar faltante' }).click();
  await cocina.getByRole('dialog', { name: '¿Qué falta?' }).getByRole('button', { name: 'Hielo' }).click();
  await expect(admin.locator('main')).toContainText('Hielo');
  await shot(admin, '06-stock');
  await admin.getByRole('button', { name: 'Resuelto' }).click();
  await expect(admin.locator('main')).not.toContainText('Hielo');

  // ---------- venta directa en la caja: una gaseosa, sin mesa ----------
  await tab(admin, 'Vender');
  await admin.getByRole('button', { name: /Pepsi lata \$/ }).first().click();
  await admin.getByRole('button', { name: /Seguir ›/ }).click();
  const venta = admin.getByRole('dialog', { name: 'Venta' });
  await venta.getByRole('button', { name: /Transferencia/ }).click();
  await venta.getByRole('button', { name: 'Cobrar $1.700' }).click();
  await expect(admin.getByRole('status')).toContainText('Venta A-1: $1.700');

  // ---------- encargue para retirar: a nombre de Juan, queda anotado "a cuenta" ----------
  await admin.getByRole('button', { name: /Pancho \$/ }).first().click();
  await admin.getByRole('button', { name: /Seguir ›/ }).click();
  await venta.getByRole('tab', { name: '📦 Encargue / retirar' }).click();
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
  const payJuan = admin.getByRole('dialog', { name: 'Cobrar Para retirar · Juan' });
  await payJuan.getByRole('button', { name: /A cuenta/ }).click();
  await expect(payJuan.getByLabel('Nombre de quien queda debiendo')).toHaveValue('Juan');
  await expect(payJuan.getByRole('button', { name: 'Cobrar y cerrar Para retirar · Juan' })).toBeDisabled(); // falta el teléfono
  await payJuan.getByLabel('Teléfono de quien queda debiendo').fill('343 501 8450');
  await payJuan.getByRole('button', { name: 'Cobrar y cerrar Para retirar · Juan' }).click();
  await expect(admin.getByRole('status')).toContainText('Para retirar · Juan cerrada: $1.500 (a cuenta (Juan))');
  await expect(retirar).toContainText('pagado');
  await retirar.getByRole('button', { name: 'Entregado al cliente' }).click();
  await expect(admin.locator('section', { hasText: 'Para retirar (' })).toHaveCount(0);

  // ---------- Anotados: Juan debe $1.500; vuelve y paga en efectivo ----------
  await tab(admin, 'Anotados');
  const juan = admin.locator('section', { hasText: 'Juan' });
  await expect(juan).toContainText('$1.500');
  await expect(juan).toContainText('343 501 8450');
  await shot(admin, '07b-anotados');
  await juan.getByRole('button', { name: 'Cobrar' }).click();
  await admin.getByRole('dialog', { name: 'Cobrar a Juan' }).getByRole('button', { name: 'Cobrar $1.500' }).click();
  await expect(admin.getByRole('status')).toContainText('Cobrado $1.500 a Juan · deuda cancelada');
  await expect(admin.locator('main')).toContainText('No hay nada anotado');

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
  await expect(moza.getByRole('button', { name: /^Mesa 7/ })).toContainText('$3.200');
  await shot(moza, '08-sin-senal');

  // cocina todavía no lo tiene (no hay forma de que llegue sin internet)
  await cocina.waitForTimeout(2000);
  await expect(cocina.locator('article', { hasText: 'L-3' })).toHaveCount(0);

  // vuelve la señal: llega solo, una sola vez
  await moza.context().setOffline(false);
  await expect(cocina.locator('article', { hasText: 'L-3 · Mesa 7' })).toHaveCount(1, { timeout: 45_000 });
  await expect(moza.getByRole('banner')).toContainText('En línea', { timeout: 45_000 });

  // ---------- la caja ve el día y cierra ----------
  await tab(admin, 'Hoy');
  const main = admin.locator('main');
  await expect(main).toContainText('$20.900'); // cobrado: mesa 5 + gaseosa en caja + lo que pagó Juan de su deuda
  await expect(main).toContainText('$1.500 de deudas');
  await expect(main).toContainText('Mesas y pedidos sin cobrar (1)');
  await expect(admin.locator('tr', { hasText: 'Ana' })).toContainText('$19.200'); // efectivo: cobró la caja
  await expect(main).toContainText('2× Hamburguesa simple');
  // control: vendido $24.100 = cobrado $19.400 (sin la deuda) + anotado $1.500 + sin cobrar $3.200
  await expect(main).toContainText('✔ Control: lo vendido coincide con la plata');

  // la gaseosa se pagó por transferencia: la caja mira la app del banco y la marca como que llegó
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
  await expect(main).toContainText('gastos $3.000 · ganancia $17.900');
  await shot(admin, '09-caja');

  await admin.getByRole('button', { name: /Cerrar la caja del día/ }).click();
  const cierre = admin.getByRole('dialog', { name: 'Cerrar la caja' });
  await expect(cierre).toContainText('Queda 1 mesa o pedido sin cobrar');
  await expect(cierre).not.toContainText('sin verificar');
  await cierre.getByPlaceholder('$0').fill('5000');
  await expect(cierre).toContainText('Gastos pagados con la caja');
  await expect(cierre).toContainText('Tendría que haber en la caja$21.200'); // 5.000 + 19.200 en efectivo − 3.000 del hielo
  await cierre.getByPlaceholder('Contá la plata de la caja').fill('21200');
  await expect(cierre).toContainText('Cierra justo ✔');
  await expect(cierre).toContainText('Ganancia del día: $17.900');
  await cierre.getByRole('button', { name: 'Guardar cierre' }).click();
  await expect(admin.getByRole('status')).toContainText('Caja cerrada: $20.900 cobrados · cierra justo');

  // ---------- reportes ----------
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Reportes', exact: true }).click();
  await admin.getByRole('tab', { name: 'Hoy' }).click();
  await expect(main).toContainText('$20.900');
  await expect(main).toContainText('$17.900'); // ganancia
  await expect(main).toContainText('✔ Control: lo vendido coincide con lo que entró a la caja');
  await expect(admin.getByRole('figure', { name: /Productos/ })).toContainText('Hamburguesa simple');
  await shot(admin, '10-reportes');

  // ---------- con Coordinación: la comida espera a que la manden a cocina ----------
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await admin.getByLabel(/Hay una persona coordinando la cocina/).check();
  await admin.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(admin.getByRole('status')).toContainText('Ajustes guardados');

  await moza.getByRole('button', { name: '＋ Nueva mesa' }).click();
  await moza.getByLabel('Número de mesa').fill('9');
  await moza.getByRole('button', { name: /Elegir productos/ }).click();
  await order(moza, ['Pancho'], 'Enviar a Coordinación');
  await expect(moza.getByRole('status')).toContainText('L-4 enviado a Coordinación (Mesa 9)');
  await expect(cocina.locator('main')).toContainText('Hay 1 pedido esperando que Coordinación lo mande a cocina');
  await expect(cocina.locator('article', { hasText: 'L-3 · Mesa 7' })).toHaveCount(1); // lo que ya estaba en cocina sigue ahí
  await expect(cocina.locator('article', { hasText: 'L-4' })).toHaveCount(0);

  await admin.getByRole('banner').getByRole('button', { name: /Ana/ }).click();
  await admin.getByRole('dialog', { name: 'Ana' }).getByRole('button', { name: /Coordinación/ }).click();
  const ayudaCoord = admin.getByRole('dialog', { name: 'Cómo se usa: coordinación' });
  await ayudaCoord.getByRole('button', { name: 'Entendido' }).click();
  await expect(main).toContainText('Por mandar a cocina (1)');
  await shot(admin, '10b-coordinacion');
  await admin.getByRole('button', { name: 'Mandar a cocina ✔' }).click();
  await expect(cocina.locator('article', { hasText: 'L-4 · Mesa 9' })).toHaveCount(1);
  await expect(main).toContainText('Por mandar a cocina (0)');
});

test('carta fácil de cambiar, menú para clientes, pedido por WhatsApp y modo práctica', async ({ browser }) => {
  const admin = await createCantina(browser, 'bea@gmail.com', 'Bea Gómez', 'Cantina Dos');
  await pickPuesto(admin, 'Caja');
  const main = admin.locator('main');
  const status = admin.getByRole('status');
  await tab(admin, 'Más');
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
  await expect(precios).toContainText('Así quedan (10 productos)');
  await expect(precios).toContainText('7up 500 ml$2.000 → $2.200'); // en el orden de la carta
  await precios.getByRole('button', { name: 'Aplicar' }).click();
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Cambiar', exact: true }).click();
  await expect(status).toContainText('10 precios actualizados');
  await expect(admin.getByRole('button', { name: /^Precio de Pepsi lata:/ })).toHaveText('$1.900');

  // agregar un producto en una categoría
  const aguas = admin.locator('section', { has: admin.getByRole('heading', { name: 'Aguas y jugos' }) });
  await aguas.getByRole('button', { name: '+ Agregar acá' }).click();
  const nuevo = admin.getByRole('dialog', { name: 'Nuevo producto' });
  await nuevo.getByLabel('Nombre', { exact: true }).fill('Limonada');
  await nuevo.getByLabel(/^Precio/).fill('2500');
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
  await expect(admin.locator('div').filter({ hasText: /^Papas cono · \$4\.000Volver a poner$/ }).getByRole('button', { name: 'Volver a poner' })).toBeVisible();

  // renombrar una categoría
  await admin.locator('section', { has: admin.getByRole('heading', { name: 'Postres' }) }).getByRole('button', { name: '✏️ Renombrar' }).click();
  const renombrar = admin.getByRole('alertdialog');
  await renombrar.getByRole('textbox').fill('Dulces');
  await renombrar.getByRole('button', { name: 'Cambiar nombre' }).click();
  await expect(admin.getByRole('heading', { name: 'Dulces' })).toBeVisible();
  await expect(admin.getByRole('heading', { name: 'Postres' })).toHaveCount(0);
  await shot(admin, '11-carta');

  // pegar una lista de precios (la que arma Claude a partir de un PDF): cambia lo que ya está y agrega lo nuevo
  await admin.getByRole('button', { name: '📄 Pegar lista de precios' }).click();
  const lista = admin.getByRole('dialog', { name: 'Cambios en la carta' });
  await lista.getByRole('textbox').fill(['Pizza común;$ 9.500;Pizzas', 'pepsi 1,5 l;5000;Gaseosas', 'Pizza fugazza;12500;Pizzas', 'Alfajor Jorgito;1200;Kiosco'].join(String.fromCharCode(10)));
  await expect(lista).toContainText('2 productos cambian · 2 productos nuevos');
  await expect(lista).toContainText('Pizza común$9.000 → $9.500');
  await expect(lista).toContainText('＋ Pizza fugazza (Pizzas)');
  await shot(admin, '11b-pegar-lista');
  await lista.getByRole('button', { name: 'Aplicar' }).click();
  await expect(status).toContainText('2 productos cambiados, 2 productos agregados');
  await expect(admin.getByRole('button', { name: /^Precio de Pizza común:/ })).toHaveText('$9.500');
  await expect(admin.getByRole('button', { name: /^Precio de Pepsi 1,5 L:/ })).toHaveText('$5.000');
  await expect(admin.getByRole('button', { name: /^Precio de Pizza fugazza:/ })).toHaveText('$12.500');
  await expect(admin.getByRole('button', { name: /^Precio de Alfajor Jorgito:/ })).toHaveText('$1.200');

  // el botón de la carta Grupo Uno 2026/27 solo aparece con la carta vacía
  await expect(admin.getByRole('button', { name: '📋 Cargar la carta Grupo Uno 2026/27' })).toHaveCount(0);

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
  await expect(venta.getByRole('tab', { name: '📦 Encargue / retirar' })).toHaveAttribute('aria-selected', 'true');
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
  await venta.getByRole('button', { name: 'Guardar pedido para retirar · $6.100' }).click();
  const misma = admin.getByRole('alertdialog');
  await expect(misma).toContainText('Ya hay un pedido sin cobrar a nombre de María');
  await misma.getByRole('button', { name: 'Sí, es la misma' }).click();
  await expect(status).toContainText('enviado a cocina (María)');

  // el mismo link abierto en otro celular (sin la app de esta cantina) no carga nada
  const otro = await newDevice(browser);
  await otro.goto(pedidoLink!);
  await expect(otro.getByText(/Abrilo en el celular de la caja/)).toBeVisible();

  // en iPhone la app instalada no comparte la sesión con Safari (donde abren los links): se pega el link
  await tab(admin, 'Más');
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
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await admin.getByRole('button', { name: /Prender el modo práctica/ }).click();
  const alerta = admin.getByRole('alertdialog');
  await expect(alerta).toBeVisible();
  await alerta.getByRole('button', { name: 'Cancelar' }).click(); // cancelar no prende nada
  await expect(alerta).toHaveCount(0);
  await expect(admin.getByText(/MODO PRÁCTICA/)).toHaveCount(0);
  await admin.getByRole('button', { name: /Prender el modo práctica/ }).click();
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Prender', exact: true }).click();
  await expect(admin.getByText(/MODO PRÁCTICA/)).toBeVisible();

  await tab(admin, 'Vender');
  await expect(admin.locator('section', { hasText: 'Para retirar (' })).toHaveCount(0); // lo real no se ve en práctica
  await admin.getByRole('button', { name: /Pepsi lata \$/ }).first().click();
  await admin.getByRole('button', { name: /Seguir ›/ }).click();
  await venta.getByRole('button', { name: /Transferencia/ }).click();
  await venta.getByRole('button', { name: 'Cobrar $1.900' }).click();
  await expect(status).toContainText('$1.900');

  // la caja de práctica funciona igual (para aprender a cerrar), pero el cierre no se guarda
  await tab(admin, 'Hoy');
  await expect(main).toContainText('$1.900');
  await expect(main).toContainText('Transferencias y MP por verificar (1)');
  await expect(main).toContainText('Mesas y pedidos sin cobrar (0)');
  await shot(admin, '14-practica');
  await admin.getByRole('button', { name: /Cerrar la caja del día/ }).click();
  const cierre = admin.getByRole('dialog', { name: 'Cerrar la caja' });
  await cierre.getByPlaceholder('Contá la plata de la caja').fill('0');
  await cierre.getByRole('button', { name: 'Guardar cierre' }).click();
  await expect(status).toContainText('Como es práctica, no se guardó nada');

  // se apaga: vuelve lo real y la venta de práctica no aparece por ningún lado
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await admin.getByRole('button', { name: 'Apagar el modo práctica' }).click();
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Apagar', exact: true }).click();
  await expect(admin.getByText(/MODO PRÁCTICA/)).toHaveCount(0);
  await tab(admin, 'Hoy');
  await expect(main).toContainText('Mesas y pedidos sin cobrar (1)');
  await expect(main).not.toContainText('por verificar');
  await expect(main).not.toContainText('$1.900');
});

test('mozo cobra con la caja apagada y rinde el efectivo, envío a domicilio y mostrar la cuenta', async ({ browser }) => {
  const admin = await createCantina(browser, 'rosa@gmail.com', 'Rosa Gómez', 'Cantina Rendición');
  await pickPuesto(admin, 'Caja');

  // la caja deja que los mozos cobren (Ajustes) y suma a Lucía al equipo
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await admin.getByLabel(/Toda la plata entra por la caja/).uncheck();
  await admin.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(admin.getByRole('status')).toContainText('Ajustes guardados');
  await admin.getByRole('button', { name: 'Equipo', exact: true }).click();
  const linkLucia = await addPerson(admin, 'Lucía', '1111');

  // (c) la moza abre una mesa y muestra la cuenta: total y QR
  const moza = await newDevice(browser);
  await joinWithPin(moza, linkLucia, 'Lucía', '1111');
  await pickPuesto(moza, 'Mozo/a');
  await moza.getByRole('button', { name: '＋ Nueva mesa' }).click();
  await moza.getByLabel('Número de mesa').fill('3');
  await moza.getByRole('button', { name: /Elegir productos/ }).click();
  await order(moza, ['Pepsi lata'], 'Agregar a la cuenta');
  await moza.getByRole('button', { name: /^Mesa 3/ }).click();
  await moza.getByRole('button', { name: '🧾 Mostrar la cuenta' }).click();
  const cuenta = moza.getByRole('dialog', { name: /Cuenta · Mesa 3/ });
  await expect(cuenta).toContainText('$1.700');
  await expect(cuenta.getByRole('img', { name: /QR/ })).toBeVisible();
  await cuenta.getByRole('button', { name: 'Cerrar' }).click();

  // (a) con la caja apagada la moza cobra en efectivo; la caja lo ve y confirma que lo recibió
  await moza.getByRole('button', { name: /Cobrar \$1\.700 y cerrar/ }).click();
  await moza.getByRole('dialog', { name: 'Cobrar Mesa 3' }).getByRole('button', { name: 'Cobrar y cerrar Mesa 3' }).click();
  await expect(moza.getByRole('status')).toContainText('Mesa 3 cerrada: $1.700 (efectivo)');
  await tab(admin, 'Hoy');
  await expect(admin.locator('main')).toContainText('Efectivo que tienen los mozos');
  await admin.getByRole('button', { name: 'Recibí $1.700 ✓' }).click();
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Sí, lo recibí' }).click();
  await expect(admin.getByRole('button', { name: /^Recibí/ })).toHaveCount(0);
  await expect(admin.locator('main')).not.toContainText('Efectivo que tienen los mozos');

  // (b) encargue con envío a domicilio: pide dirección y teléfono y se ve en la lista
  await tab(admin, 'Vender');
  await admin.getByRole('button', { name: /Pepsi lata \$/ }).first().click();
  await admin.getByRole('button', { name: /Seguir ›/ }).click();
  const venta = admin.getByRole('dialog', { name: 'Venta' });
  await venta.getByRole('tab', { name: '📦 Encargue / retirar' }).click();
  await venta.getByLabel('Nombre del cliente').fill('Marta');
  await venta.getByRole('tab', { name: '🛵 Envío a domicilio' }).click();
  await expect(venta.getByRole('button', { name: /Guardar pedido para retirar/ })).toBeDisabled(); // falta dirección y teléfono
  await venta.getByLabel('Dirección del envío').fill('San Martín 456');
  await venta.getByLabel('Teléfono del cliente').fill('343 501 8450');
  await venta.getByRole('button', { name: /Guardar pedido para retirar/ }).click();
  const lista = admin.locator('section', { hasText: 'Encargues y para retirar (' });
  await expect(lista).toContainText('Marta');
  await expect(lista).toContainText('San Martín 456');
  await expect(lista).toContainText('343 501 8450');
});

test('cantina: quien está en Cocina / Cantina vende lo del mostrador y rinde el efectivo; el mozo no ve esa solapa', async ({ browser }) => {
  const admin = await createCantina(browser, 'nora.cantina@gmail.com', 'Nora Díaz', 'Cantina Mostrador');
  await pickPuesto(admin, 'Caja');

  // la caja deja que el equipo cobre (Ajustes) y suma a Lucía (mozo) y Carla (cocina / cantina)
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await admin.getByLabel(/Toda la plata entra por la caja/).uncheck();
  await admin.getByLabel(/WhatsApp donde reciben pedidos/).fill('11 2233 4455');
  await admin.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(admin.getByRole('status')).toContainText('Ajustes guardados');
  const menuUrl = await admin.locator('input[readonly]').inputValue();
  await admin.getByRole('button', { name: 'Equipo', exact: true }).click();
  const linkLucia = await addPerson(admin, 'Lucía', '1111');
  const linkCarla = await addPerson(admin, 'Carla', '2222');

  // el mozo (puesto Mesas) no tiene Cantina ni Vender
  const moza = await newDevice(browser);
  await joinWithPin(moza, linkLucia, 'Lucía', '1111');
  await pickPuesto(moza, 'Mozo/a');
  const navMoza = moza.getByRole('navigation');
  await expect(navMoza).toContainText('Mesas');
  await expect(navMoza.getByRole('button', { name: /Cantina|Vender/ })).toHaveCount(0);
  await expect(moza.getByRole('button', { name: '📲 WhatsApp de pedidos' })).toHaveCount(0);
  await moza.getByRole('button', { name: '＋ Nueva mesa' }).click();
  await moza.getByLabel('Número de mesa').fill('2');
  await moza.getByRole('button', { name: /Elegir productos/ }).click();
  await order(moza, ['Pancho']);

  // Cocina / Cantina: la solapa Cocina sigue mostrando lo que hay que preparar
  const cocina = await newDevice(browser, TABLET);
  await joinWithPin(cocina, linkCarla, 'Carla', '2222');
  await pickPuesto(cocina, 'Cocina / Cantina');
  await expect(cocina.locator('article', { hasText: 'Mesa 2' })).toHaveCount(1);

  // la solapa Cantina: solo venta directa, sin nada de la caja
  const nav = cocina.getByRole('navigation');
  await expect(nav.getByRole('button', { name: /^(Hoy|Anotados|Stock|Más|Vender)/ })).toHaveCount(0);
  await tab(cocina, 'Cantina');
  await expect(cocina.locator('main')).not.toContainText('Ingreso extra');
  await expect(cocina.locator('main')).toContainText('Pegar pedido de WhatsApp');
  // el WhatsApp de pedidos se cambia desde acá (solo el número; Ajustes sigue siendo de Administración)
  const waBtn = cocina.getByRole('button', { name: '📲 WhatsApp de pedidos' });
  await waBtn.click();
  const waSheet = cocina.getByRole('dialog', { name: 'WhatsApp de pedidos' });
  await expect(waSheet).toContainText('Ahora: +54 9 11 2233-4455');
  await waSheet.getByLabel(/WhatsApp donde reciben pedidos/).fill('343 633 7165');
  await expect(waSheet).toContainText('Se va a usar: +5493436337165');
  await waSheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(cocina.getByRole('status')).toContainText('+54 9 343 633-7165');
  await waBtn.click();
  await expect(waSheet).toContainText('Ahora: +54 9 343 633-7165');
  await expect(waSheet.getByRole('link', { name: 'Probar', exact: true })).toHaveAttribute('href', 'https://wa.me/5493436337165');
  await cocina.keyboard.press('Escape');
  await cocina.getByRole('button', { name: /Pepsi lata \$/ }).first().click();
  await cocina.getByRole('button', { name: /Seguir ›/ }).click();
  const venta = cocina.getByRole('dialog', { name: 'Venta' });
  await expect(venta.getByRole('tab', { name: /Encargue/ })).toBeVisible();
  await venta.getByRole('button', { name: /Efectivo/ }).click();
  await venta.getByRole('button', { name: 'Cobrar $1.700' }).click();
  await expect(cocina.getByRole('status')).toContainText('$1.700');

  // un cliente pide por el WhatsApp de la cantina: el mensaje se pega y el pedido se carga en la Cantina
  const cliente = await newDevice(browser);
  await cliente.route('https://wa.me/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>WhatsApp</h1>' }));
  await cliente.goto(menuUrl);
  await expect(cliente.getByRole('button', { name: 'Agregar Pepsi lata', exact: true })).toBeVisible({ timeout: 30_000 });
  await cliente.getByRole('button', { name: 'Agregar Pepsi lata', exact: true }).click();
  await cliente.getByLabel('Tu nombre').fill('Marta');
  await cliente.getByRole('button', { name: /Pedir por WhatsApp/ }).click();
  await cliente.waitForURL(/wa\.me/);
  expect(cliente.url()).toContain('wa.me/5493436337165'); // la carta usa el número cargado desde la Cantina
  const texto = new URL(cliente.url()).searchParams.get('text') ?? '';
  await cocina.getByRole('button', { name: '📋 Pegar pedido de WhatsApp' }).click();
  const pegar = cocina.getByRole('dialog', { name: 'Pegar pedido de WhatsApp' });
  await pegar.getByLabel('Mensaje del cliente').fill(texto);
  await pegar.getByRole('button', { name: 'Cargar el pedido de Marta' }).click();
  const ventaWa = cocina.getByRole('dialog', { name: 'Venta' });
  await expect(ventaWa.getByRole('tab', { name: '📦 Encargue / retirar' })).toHaveAttribute('aria-selected', 'true');
  await expect(ventaWa.getByLabel('Nombre del cliente')).toHaveValue('Marta');
  await ventaWa.getByRole('button', { name: /Guardar pedido para retirar/ }).click();
  await expect(cocina.locator('section', { hasText: 'Encargues y para retirar (' })).toContainText('Marta');
  await tab(cocina, 'Mi caja');
  await expect(cocina.locator('main')).toContainText('Efectivo para rendir en caja: $1.700');
  await tab(cocina, 'Cocina');
  await expect(cocina.locator('article', { hasText: 'Mesa 2' })).toHaveCount(1);

  // la caja ve ese efectivo y confirma que lo recibió
  await tab(admin, 'Hoy');
  await expect(admin.locator('main')).toContainText('Efectivo que tienen los mozos');
  await expect(admin.locator('main')).toContainText('Carla');
  await admin.getByRole('button', { name: 'Recibí $1.700 ✓' }).click();
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Sí, lo recibí' }).click();
  await expect(admin.getByRole('button', { name: /^Recibí/ })).toHaveCount(0);

  // Administración ve en Ajustes el número que se cambió desde la Cantina
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await expect(admin.getByLabel(/WhatsApp donde reciben pedidos/)).toHaveValue('5493436337165');
  await expect(admin.locator('main')).toContainText('Se va a usar: +5493436337165');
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

/** Cambia de puesto desde el nombre de arriba (la primera vez en cada puesto se abre sola la ayuda). */
async function switchPuesto(page: Page, who: string, puesto: RegExp, firstTime: boolean) {
  await page.getByRole('banner').getByRole('button', { name: new RegExp(who) }).click();
  await page.getByRole('dialog', { name: who }).getByRole('button', { name: puesto }).click();
  if (firstTime) await page.getByRole('dialog', { name: /^Cómo se usa/ }).getByRole('button', { name: 'Entendido' }).click();
}

test('carta en Excel: bajarla y subirla, cambios desde un .csv, y nombres de los puestos', async ({ browser }) => {
  const admin = await createCantina(browser, 'carla.excel@gmail.com', 'Elena Ruiz', 'Cantina Excel');
  // los puestos con sus nombres nuevos
  await expect(admin.getByRole('button', { name: /💰 Caja/ })).toBeVisible();
  await expect(admin.getByRole('button', { name: /🍳 Cocina \/ Cantina/ })).toBeVisible();
  await expect(admin.getByRole('button', { name: /Cantina \(caja\)/ })).toHaveCount(0);
  await pickPuesto(admin, 'Caja');
  const status = admin.getByRole('status');
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Carta', exact: true }).click();

  // bajar la carta en Excel y subir ese mismo archivo: no hay nada para cambiar
  const [descarga] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: '📥 Bajar la carta en Excel' }).click()]);
  expect(descarga.suggestedFilename()).toMatch(/^carta-.*\.xlsx$/);
  const xlsx = 'test-results/carta-descargada.xlsx';
  await descarga.saveAs(xlsx);
  await admin.locator('input[type=file]').setInputFiles(xlsx);
  const cambios = admin.getByRole('dialog', { name: 'Cambios en la carta' });
  await expect(cambios).toContainText('Nada para cambiar todavía');
  await cambios.getByRole('button', { name: 'Cerrar' }).click();

  // un .csv con un precio distinto y un producto nuevo
  const csv = ['Nombre;Precio;Categoría', 'Pancho;1800;Panchos', 'Budín;1200;Kiosco'].join('\n');
  await admin.locator('input[type=file]').setInputFiles({ name: 'cambios.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf-8') });
  await expect(cambios).toContainText('1 producto cambia · 1 producto nuevo');
  await cambios.getByRole('button', { name: 'Aplicar' }).click();
  await expect(status).toContainText('1 producto cambiado, 1 producto agregado');
  await expect(admin.getByRole('button', { name: /^Precio de Pancho:/ })).toHaveText('$1.800');
  await expect(admin.getByRole('button', { name: /^Precio de Budín:/ })).toHaveText('$1.200');

  // el orden de la carta: los combos arriba de todo (sin Excel), y un producto más abajo dentro de su categoría
  const main = admin.locator('main');
  const primeraCat = () => main.locator('section > div > h2').first();
  await expect(primeraCat()).not.toHaveText('Combos para llevar');
  await admin.getByRole('button', { name: '↕ Cambiar el orden de la carta' }).click();
  const orden = admin.getByRole('dialog', { name: 'Orden de la carta' });
  await orden.getByRole('button', { name: 'Poner Combos para llevar primera' }).click();
  await orden.getByRole('button', { name: /Combos para llevar/ }).first().click(); // abre sus productos
  const combos = orden.getByRole('listitem').filter({ has: admin.getByRole('button', { name: 'Poner Combos para llevar primera' }) });
  const primerCombo = (await combos.getByRole('listitem').first().textContent())!.replace(/[▲▼]/g, '').trim();
  await orden.getByRole('button', { name: `Bajar ${primerCombo}`, exact: true }).click();
  await expect(combos.getByRole('listitem').nth(1)).toContainText(primerCombo);
  await shot(admin, '13-orden-carta');
  await orden.getByRole('button', { name: 'Listo' }).click();
  await expect(primeraCat()).toHaveText('Combos para llevar');
  // los mozos y la caja ven la carta en ese orden
  await tab(admin, 'Vender');
  await expect(main.locator('section h2').first()).toHaveText('Combos para llevar');

  // ordenar con un archivo: la carta entera con otra categoría arriba (como mover filas en el Excel y subirlo)
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Carta', exact: true }).click();
  await admin.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await admin.getByRole('button', { name: 'Copiar la carta' }).click();
  const filas = (await admin.evaluate(() => navigator.clipboard.readText())).split('\n');
  const ultima = filas.at(-1)!.split(';')[2]!;
  const reordenada = [...filas.filter((f) => f.split(';')[2] === ultima), ...filas.filter((f) => f.split(';')[2] !== ultima)].join('\n');
  await admin.locator('input[type=file]').setInputFiles({ name: 'carta.csv', mimeType: 'text/csv', buffer: Buffer.from(reordenada, 'utf-8') });
  await expect(cambios).toContainText('La carta queda en el orden de la lista');
  await cambios.getByRole('button', { name: 'Aplicar' }).click();
  await expect(status).toContainText('la carta quedó en el orden de la lista');
  await expect(primeraCat()).toHaveText(ultima);
  await expect(main.locator('section > div > h2').nth(1)).toHaveText('Combos para llevar');
});

// fechas de jornada como en src/domain/jornada.ts (cambia a las 6 AM, hora argentina)
const jornadaKey = (ms: number) => new Date(ms - 9 * 3_600_000).toISOString().slice(0, 10);
const shiftJornada = (key: string, days: number) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const formatJornada = (key: string) => key.split('-').reverse().join('/');

/** Escribe documentos directo en el emulador (como administrador, sin reglas): para armar un día anterior. */
async function seedDoc(path: string, fields: Record<string, unknown>) {
  const val = (v: unknown): unknown =>
    v === null
      ? { nullValue: null }
      : typeof v === 'boolean'
        ? { booleanValue: v }
        : typeof v === 'number'
          ? Number.isInteger(v)
            ? { integerValue: String(v) }
            : { doubleValue: v }
          : typeof v === 'string'
            ? { stringValue: v }
            : Array.isArray(v)
              ? { arrayValue: { values: v.map(val) } }
              : { mapValue: { fields: Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, val(x)])) } };
  const res = await fetch(`http://127.0.0.1:8080/v1/projects/demo-cantina/databases/(default)/documents/${path}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, x]) => [k, val(x)])) }),
  });
  expect(res.ok).toBe(true);
}

test('anular un pedido cobrado anula su cobro, corregir cómo pagó, y cobrar lo que quedó sin cobrar (hoy y de otro día)', async ({ browser }) => {
  const admin = await createCantina(browser, 'dora.anula@gmail.com', 'Dora Pérez', 'Cantina Anula');
  await pickPuesto(admin, 'Caja');
  const main = admin.locator('main');
  const control = '✔ Control: lo vendido coincide con la plata';

  // venta en caja en efectivo (un pancho que pasa por cocina)
  await tab(admin, 'Vender');
  await admin.getByRole('button', { name: /Pancho \$/ }).first().click();
  await admin.getByRole('button', { name: /Seguir ›/ }).click();
  const venta = admin.getByRole('dialog', { name: 'Venta' });
  await venta.getByRole('button', { name: /Efectivo/ }).click();
  await venta.getByRole('button', { name: 'Cobrar $1.500' }).click();
  await expect(admin.getByRole('status')).toContainText('Venta D-1: $1.500');

  // se anula el pedido ya cobrado desde la cocina: avisa que el cobro también se anula
  await switchPuesto(admin, 'Dora', /Cocina \/ Cantina/, true);
  await admin.locator('article', { hasText: 'D-1' }).getByRole('button', { name: 'Anular' }).click();
  const anular = admin.getByRole('alertdialog');
  await expect(anular).toContainText('se anula también el cobro');
  await anular.getByRole('textbox').fill('se cargó mal');
  await anular.getByRole('button', { name: 'Anular pedido' }).click();
  await expect(admin.locator('article', { hasText: 'D-1' })).toHaveCount(0);
  await switchPuesto(admin, 'Dora', /💰 Caja/, false);
  await tab(admin, 'Hoy');
  await expect(main).toContainText('ANULADO');
  await expect(main).toContainText(control);

  // una mesa con dos pedidos, cobrada
  await tab(admin, 'Mesas');
  await admin.getByRole('button', { name: '＋ Nueva mesa' }).click();
  await admin.getByLabel('Número de mesa').fill('3');
  await admin.getByRole('button', { name: /Elegir productos/ }).click();
  await order(admin, ['Pancho']);
  await admin.getByRole('button', { name: /^Mesa 3/ }).click();
  await admin.getByRole('button', { name: '＋ Agregar pedido' }).click();
  await order(admin, ['Pepsi lata'], 'Agregar a la cuenta');
  await admin.getByRole('button', { name: /^Mesa 3/ }).click();
  await admin.getByRole('button', { name: /Cobrar \$3\.200 y cerrar/ }).click();
  await admin.getByRole('dialog', { name: 'Cobrar Mesa 3' }).getByRole('button', { name: 'Cobrar y cerrar Mesa 3' }).click();
  await expect(admin.getByRole('status')).toContainText('Mesa 3 cerrada: $3.200');
  await expect(admin.getByRole('button', { name: /^Mesa 3/ })).toHaveCount(0);

  // se cobró en efectivo pero pagó por transferencia: Corregir › Fue por transferencia (un solo paso)
  await tab(admin, 'Hoy');
  await expect(main).toContainText(control);
  await main.getByRole('button', { name: 'Corregir', exact: true }).click();
  const corregir = admin.getByRole('dialog', { name: 'Corregir el cobro' });
  await expect(corregir).toContainText('Mesa 3');
  await corregir.getByRole('button', { name: /Fue por transferencia/ }).click();
  await expect(admin.getByRole('status')).toContainText('Corregido: Mesa 3 $3.200 ahora es transferencia');
  await expect(main).toContainText('Transferencias y MP por verificar (1)');
  await expect(main).toContainText('Mesas y pedidos sin cobrar (0)');
  await expect(main).toContainText(control);

  // se anula ese cobro (se devolvió la plata): la mesa vuelve a quedar sin cobrar y se cobra desde Hoy
  await main.getByRole('button', { name: 'Corregir', exact: true }).click();
  await corregir.getByRole('button', { name: 'Anular el cobro' }).click();
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Anular', exact: true }).click();
  await expect(main).toContainText('Mesas y pedidos sin cobrar (1)');
  await main.getByRole('button', { name: /Mesa 3.*Cobrar ›/ }).click();
  await admin.getByRole('button', { name: /Cobrar \$3\.200 y cerrar/ }).click();
  await admin.getByRole('dialog', { name: 'Cobrar Mesa 3' }).getByRole('button', { name: 'Cobrar y cerrar Mesa 3' }).click();
  await expect(main).toContainText('Mesas y pedidos sin cobrar (0)');
  await expect(main).toContainText(control);

  // una venta en caja de AYER a la que le anularon el cobro (para corregirlo) y nadie la volvió a cobrar:
  // desde Más › Historial se va al día anterior y se cobra ahí (queda en el día de la venta)
  const session = await admin.evaluate(() => JSON.parse(localStorage.getItem('cantina-session') ?? 'null') as { cid: string; staffId: string });
  const ayer = shiftJornada(jornadaKey(Date.now()), -1);
  const t0 = Date.now() - 26 * 3_600_000;
  const base = `cantinas/${session.cid}`;
  await seedDoc(`${base}/orders/ayer-donas`, {
    jornada: ayer, code: 'D-9', seq: 9, lugar: 'caja', mesa: null, cliente: null, note: '', total: 4000, kitchen: false,
    items: [{ pid: 'dona', name: 'Dona', price: 1000, qty: 4, cat: 'Postres', station: 'directo', note: '' }],
    by: session.staffId, byName: 'Dora', sentAt: t0, readyAt: t0, deliveredAt: t0, done: true, closedAt: t0, closedBy: session.staffId,
  });
  await seedDoc(`${base}/payments/ayer-donas-pago`, {
    jornada: ayer, orderIds: ['ayer-donas'], label: 'Venta en caja', lugar: 'caja', amount: 4000, method: 'efectivo',
    by: session.staffId, byName: 'Dora', at: t0, voidedAt: t0 + 60_000, voidedBy: session.staffId,
  });
  await tab(admin, 'Más');
  await main.getByRole('button', { name: 'Historial', exact: true }).click();
  await main.getByRole('button', { name: 'Día anterior' }).click();
  await expect(main).toContainText(formatJornada(ayer));
  const donas = main.locator('article', { hasText: 'D-9' });
  await expect(donas).toContainText('Sin cobrar: $4.000');
  await donas.getByRole('button', { name: /Venta en caja · D-9/ }).click();
  await donas.getByRole('button', { name: 'Cobrar $4.000' }).click();
  const cobrarAyer = admin.getByRole('dialog', { name: 'Cobrar Venta en caja' });
  await cobrarAyer.getByRole('button', { name: /Transferencia/ }).click();
  await cobrarAyer.getByRole('button', { name: 'Cobrar Venta en caja' }).click();
  await expect(admin.getByRole('status')).toContainText(`Venta en caja del ${formatJornada(ayer)} cobrado: $4.000 (transferencia)`);
  await expect(donas).not.toContainText('Sin cobrar');
  await expect(donas).toContainText('Cobrado $4.000 por transferencia · lo cobró Dora'); // (sigue abierto el detalle)
  await expect(donas.getByRole('button', { name: /^💵 Cobrar/ })).toHaveCount(0);
  await main.getByRole('button', { name: 'Día siguiente' }).click();
  await tab(admin, 'Hoy');
  await expect(main).toContainText(control); // hoy no cambia: el cobro quedó en el día de la venta

  // Coordinación › Historial: todo lo que pasó con cada pedido, con quién y por qué (para un reclamo)
  await switchPuesto(admin, 'Dora', /📋 Coordinación/, true);
  await tab(admin, 'Historial');
  await expect(main).toContainText('Hoy · 3 pedidos');
  await main.getByRole('button', { name: /Venta en caja · D-1/ }).click();
  await expect(main).toContainText('Anulado por Dora: se cargó mal');
  await expect(main).toContainText('Se anuló ese cobro de $1.500 · lo anuló Dora');
  await main.getByRole('button', { name: 'Solo anulados (1)' }).click();
  await expect(main.getByRole('article')).toHaveCount(1);
  await main.getByRole('button', { name: 'Solo anulados (1)' }).click();
  await main.getByLabel('Buscar en el historial').fill('3'); // la mesa 3
  await expect(main.getByRole('article')).toHaveCount(2);
  await expect(main).toContainText('Hoy · 2 de 3 pedidos');
  await main.getByRole('button', { name: /Mesa 3 · D-2/ }).click();
  await expect(main).toContainText('Cobrado $3.200 en efectivo (toda la cuenta de Mesa 3) · lo cobró Dora');
  await expect(main).toContainText('Se anuló ese cobro de $3.200 · lo anuló Dora');
  await shot(admin, '12-historial');
  await main.getByLabel('Buscar en el historial').fill('');
  await expect(main).toContainText('Cobrado $3.200 por transferencia (toda la cuenta de Mesa 3) · lo cobró Dora');
  await main.getByRole('button', { name: 'Día anterior' }).click();
  await expect(main).toContainText(`${formatJornada(ayer)} · 1 pedido`);
  await expect(main.locator('article', { hasText: 'D-9' })).not.toContainText('Sin cobrar');
  // en Coordinación no se cobra (la plata es de la Caja)
  await expect(main.getByRole('button', { name: /^Cobrar/ })).toHaveCount(0);
  await main.getByRole('button', { name: 'Día anterior' }).click();
  await expect(main).toContainText('No hay pedidos ese día.');
  await main.getByRole('button', { name: 'Día siguiente' }).click();
  await main.getByRole('button', { name: 'Día siguiente' }).click();
  await expect(main).toContainText('Hoy · 3 pedidos');
});

test('menú público: al mandar el pedido por WhatsApp el carrito queda vacío', async ({ browser }) => {
  const admin = await createCantina(browser, 'fede.menu@gmail.com', 'Fede Sosa', 'Cantina Menu');
  await pickPuesto(admin, 'Caja');
  await tab(admin, 'Más');
  await admin.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await admin.getByLabel(/WhatsApp donde reciben pedidos/).fill('11 2233 4455');
  await admin.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(admin.getByRole('status')).toContainText('Ajustes guardados');
  const menuUrl = await admin.locator('input[readonly]').inputValue();

  const cliente = await newDevice(browser);
  await cliente.route('**/wa.me/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>WhatsApp</h1>' }));
  await cliente.goto(menuUrl);
  await cliente.getByRole('button', { name: 'Agregar Pancho', exact: true }).click();
  await cliente.getByLabel('Tu nombre').fill('Lola');
  await cliente.getByRole('button', { name: /Pedir por WhatsApp/ }).click();
  await cliente.waitForURL(/wa\.me/);
  await cliente.goto(menuUrl);
  await expect(cliente.getByRole('heading', { name: 'Cantina Menu' })).toBeVisible({ timeout: 20_000 });
  await expect(cliente.getByRole('button', { name: 'Agregar Pancho', exact: true })).toBeVisible();
  await expect(cliente.getByRole('button', { name: /Pedir por WhatsApp/ })).toHaveCount(0);
});
