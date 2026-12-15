// Estructura de la app ya adentro: cada persona elige su puesto (mozo/a, cocina o caja) y ve solo
// las pantallas de ese puesto. Encabezado con el estado de la señal, pestañas y avisos.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { productComparator } from '../domain/categories';
import { canCharge, lugarLabel, orderStatus, waitsCoord } from '../domain/orders';
import { money } from '../domain/money';
import { debtorsFrom } from '../domain/payments';
import { pendingCash, unverifiedPayments } from '../domain/reports';
import type { Payment } from '../domain/types';
import type { Puesto, Role } from '../domain/types';
import { leaveCantina, publishPublicMenu, type PublicMenu } from '../data/actions';
import { puestosFor } from '../data/session';
import { useCantina } from '../data/store';
import { Mas } from '../features/admin/Admin';
import { ensureResumenes } from '../features/admin/Reportes';
import { Anotados } from '../features/caja/Anotados';
import { CajaHoy } from '../features/caja/CajaHoy';
import { Stock } from '../features/caja/Stock';
import { Venta, pendingPickups } from '../features/caja/Venta';
import { Kitchen } from '../features/cocina/Kitchen';
import { Coordinacion } from '../features/coordinacion/Coordinacion';
import { Mesas } from '../features/mesas/Mesas';
import { MiCaja, MisMesas } from '../features/mesas/MiCaja';
import { HelpSheet, InstallCard } from '../features/shared/Ayuda';
import { FaltanteSheet } from '../features/shared/Faltante';
import { SoundBanner, probarSonido, useSoundState } from '../features/shared/Sonido';
import { Historial } from '../features/coordinacion/Historial';
import { beep, keepAwake, setSound, watchAudio } from '../lib/alerts';
import { SKEW_WARNING_MS, syncClock } from '../lib/clock';
import { IMPORT_EVENT, hasImport } from '../lib/importPedido';
import { readJSON, writeJSON } from '../lib/storage';
import { notify } from '../lib/notify';
import { plural } from '../lib/text';
import { usePersisted } from '../lib/usePersisted';
import { Logo } from '../ui/Brand';
import { Btn, Sheet } from '../ui/kit';
import { askConfirm } from '../lib/ask';

export const PUESTO_INFO: Record<Puesto, { icon: string; title: string; help: string }> = {
  mesas: { icon: '🍽️', title: 'Mozo/a', help: 'Abrís mesas, les cargás pedidos y pedís la cuenta cuando la mesa quiere pagar.' },
  coordinacion: { icon: '📋', title: 'Coordinación', help: 'Recibís los pedidos de comida, los mandás a preparar y controlás que salgan.' },
  cocina: { icon: '🍳', title: 'Cocina / Cantina', help: 'Ves los pedidos que hay que preparar y avisás cuando están listos; y en la solapa Cantina vendés lo del mostrador, cargás los pedidos que llegan por WhatsApp y le rendís el efectivo a la Caja.' },
  caja: { icon: '💰', title: 'Caja', help: 'La plata: confirmás lo que entra (transferencias y el efectivo que rinden los mozos), vendés directo, encargues, pileta, anotados y cerrás la caja.' },
};
export const ROLE_LABEL: Record<Role, string> = { equipo: 'Mozo/a · Cocina / Cantina', coordinacion: 'Coordinación', caja: 'Caja', admin: 'Administración' };

interface TabDef {
  id: string;
  icon: string;
  label: string;
  badge?: number;
  el: ReactNode;
}

export function Shell({ puesto, chosen, onPuesto, onLeave }: { puesto: Puesto; chosen: boolean; onPuesto: (p: Puesto) => void; onLeave: () => void }) {
  const { me, sync, cantina } = useCantina();
  if (!sync.loaded) return <CenterMessage>Cargando…</CenterMessage>;
  if (!me)
    return (
      <CenterMessage>
        <p>No se encontró tu usuario en esta cantina.</p>
        <Btn className="mt-4" onClick={onLeave}>
          Volver a entrar
        </Btn>
      </CenterMessage>
    );
  const allowed = puestosFor(me.role, cantina?.kitchenScreen !== false);
  if (!chosen || !allowed.includes(puesto)) return <PuestoPicker allowed={allowed} onPick={onPuesto} />;
  // (en Cocina / Cantina el pedido de WhatsApp se carga en la solapa Cantina, sin pasar a la caja)
  if (puesto !== 'caja' && puesto !== 'cocina' && allowed.includes('caja')) return <ImportRedirect onPuesto={onPuesto}>{<PuestoShell key={puesto} puesto={puesto} onPuesto={onPuesto} onLeave={onLeave} />}</ImportRedirect>;
  return <PuestoShell key={puesto} puesto={puesto} onPuesto={onPuesto} onLeave={onLeave} />;
}

/** Si llega un pedido de WhatsApp a un celular que no está en caja (pero puede), lo pasa a caja. */
function ImportRedirect({ onPuesto, children }: { onPuesto: (p: Puesto) => void; children: ReactNode }) {
  const { session } = useCantina();
  useEffect(() => {
    const go = () => {
      if (hasImport(session.cid)) onPuesto('caja');
    };
    go();
    window.addEventListener(IMPORT_EVENT, go);
    return () => window.removeEventListener(IMPORT_EVENT, go);
  }, [session.cid, onPuesto]);
  return <>{children}</>;
}

function CenterMessage({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center p-6 text-center text-mut">{children}</div>;
}

export function PuestoPicker({ allowed, onPick }: { allowed: Puesto[]; onPick: (p: Puesto) => void }) {
  const { me, cantina } = useCantina();
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="grid w-full max-w-md gap-3">
        <div>
          <p className="text-mut">
            {cantina?.name} · {me?.name}
          </p>
          <h1 className="text-3xl font-extrabold">¿Dónde estás hoy?</h1>
        </div>
        {allowed.map((p) => (
          <button key={p} type="button" onClick={() => onPick(p)} className="flex items-center gap-4 rounded-2xl border-2 border-line bg-white p-4 text-left active:scale-[.98]">
            <span className="text-4xl">{PUESTO_INFO[p].icon}</span>
            <span>
              <b className="text-xl">{PUESTO_INFO[p].title}</b>
              <span className="block text-sm text-mut">{PUESTO_INFO[p].help}</span>
            </span>
          </button>
        ))}
        <p className="text-center text-sm text-mut">Se puede cambiar en cualquier momento tocando tu nombre arriba.</p>
      </div>
    </main>
  );
}

function PuestoShell({ puesto, onPuesto, onLeave }: { puesto: Puesto; onPuesto: (p: Puesto) => void; onLeave: () => void }) {
  const { me, cantina, sync, orders, faltantes, tabs: openTabs, session, jornada, debts, olderPickups, payments } = useCantina();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [installHidden, setInstallHidden] = usePersisted<boolean>('cantina-instalar-oculto', false);

  useOrderAlerts(puesto);
  useBackgroundChores();
  // pantalla siempre prendida (con la pantalla apagada la app no puede sonar); se cambia en el menú del nombre
  const [awake, setAwake] = usePersisted<boolean>(`cantina-pantalla-${puesto}`, puesto !== 'mesas');
  useEffect(() => {
    keepAwake(awake);
    return () => keepAwake(false);
  }, [awake]);
  usePublishPublicMenu(puesto === 'caja');
  // la primera vez en cada puesto se abre la ayuda sola
  useEffect(() => {
    const key = `cantina-ayuda-vista-${puesto}`;
    if (!readJSON<boolean>(key, false)) {
      writeJSON(key, true);
      setHelpOpen(true);
    }
  }, [puesto]);
  // la caja completa los resúmenes de jornadas pasadas (para los reportes de semana/temporada)
  useEffect(() => {
    if (puesto === 'caja') void ensureResumenes(session.cid, jornada).catch(() => undefined);
  }, [puesto, session.cid, jornada]);

  const myReady = orders.filter((o) => o.by === me?.id && o.lugar === 'mesa' && orderStatus(o) === 'listo').length;
  const allReady = orders.filter((o) => o.lugar === 'mesa' && orderStatus(o) === 'listo').length;
  const pickupsReady = pendingPickups([...orders, ...olderPickups]).filter((o) => orderStatus(o) === 'listo').length;
  const billsAsked = openTabs.filter((t) => t.billAt).length;
  const toCoord = orders.filter((o) => waitsCoord(o, cantina)).length;
  const mozoCobra = me ? canCharge(me.role, cantina) : false;
  const debtors = debtorsFrom(debts).filter((d) => d.saldo > 0).length;
  // lo que la caja tiene que confirmar en "Hoy": transferencias sin ver llegar + efectivo que los mozos no rindieron
  const toConfirm = puesto === 'caja' ? unverifiedPayments(payments, cantina?.practice === true).length + pendingCash(payments, cantina?.practice === true).length : 0;
  const tabsByPuesto: Record<Puesto, TabDef[]> = {
    mesas: [
      { id: 'mesas', icon: '🍽️', label: 'Mesas', badge: myReady, el: <Mesas defaultScope="mine" /> },
      mozoCobra ? { id: 'micaja', icon: '💵', label: 'Mi caja', el: <MiCaja /> } : { id: 'mismesas', icon: '📋', label: 'Mis mesas', el: <MisMesas /> },
    ],
    coordinacion: [
      { id: 'coord', icon: '📋', label: 'Coordinación', badge: toCoord || allReady || undefined, el: <Coordinacion /> },
      { id: 'mesas', icon: '🍽️', label: 'Mesas', el: <Mesas defaultScope="all" /> },
      { id: 'historial', icon: '🕘', label: 'Historial', el: <Historial /> },
    ],
    cocina: [
      { id: 'cocina', icon: '🍳', label: 'Cocina', el: <Kitchen /> },
      // el mostrador (vender lo disponible y rendir el efectivo) solo en este puesto y solo si puede cobrar
      ...(mozoCobra
        ? [
            { id: 'cantina', icon: '🛒', label: 'Cantina', el: <Venta cantina /> },
            { id: 'micaja', icon: '💵', label: 'Mi caja', el: <MiCaja /> },
          ]
        : []),
    ],
    caja: [
      { id: 'mesas', icon: '🍽️', label: 'Mesas', badge: billsAsked || allReady || undefined, el: <Mesas defaultScope="all" /> },
      { id: 'vender', icon: '🛒', label: 'Vender', badge: pickupsReady || undefined, el: <Venta /> },
      { id: 'hoy', icon: '💰', label: 'Hoy', badge: toConfirm || undefined, el: <CajaHoy /> },
      { id: 'anotados', icon: '📒', label: 'Anotados', badge: debtors || undefined, el: <Anotados /> },
      { id: 'stock', icon: '📦', label: 'Stock', badge: faltantes.length, el: <Stock /> },
      { id: 'mas', icon: '📊', label: 'Más', el: <Mas /> },
    ],
  };
  const tabs = tabsByPuesto[puesto];
  const [stored, setTab] = usePersisted<string>(`cantina-tab-${puesto}`, tabs[0]!.id);
  const current = tabs.find((t) => t.id === stored) ?? tabs[0]!;
  // pedido de WhatsApp recibido: a la pantalla "Vender"
  useEffect(() => {
    if (puesto !== 'caja' && !(puesto === 'cocina' && mozoCobra)) return;
    const go = () => {
      if (hasImport(session.cid)) setTab(puesto === 'caja' ? 'vender' : 'cantina');
    };
    go();
    window.addEventListener(IMPORT_EVENT, go);
    return () => window.removeEventListener(IMPORT_EVENT, go);
  }, [puesto, mozoCobra, session.cid, setTab]);

  const header = !sync.connected ? 'bg-bad' : 'bg-ink';
  const syncText = !sync.connected
    ? `📵 Sin señal${sync.pending ? ` · ${sync.pending} sin subir` : ''}`
    : sync.pending
      ? `⏳ Subiendo ${sync.pending}`
      : '● En línea';

  return (
    <div className="min-h-dvh">
      <header className={`${header} franja-bottom sticky top-0 z-30 flex h-[3.6rem] items-center gap-2 px-3 text-white`}>
        <span className="flex h-10 w-12 flex-none items-center justify-center rounded-lg bg-white p-0.5">
          <Logo className="max-h-full w-auto" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-lg leading-tight font-bold">
            <span className="truncate">{cantina?.name ?? 'Cantina'}</span>
            {cantina?.practice && <span className="flex-none rounded-full bg-yellow-300 px-2 text-xs font-extrabold text-ink">🧪 PRÁCTICA</span>}
          </div>
          <div className={`text-xs ${sync.connected && !sync.pending ? 'text-green-300' : 'text-white'}`}>{syncText}</div>
        </div>
        <button type="button" onClick={() => setMenuOpen(true)} className="max-w-[55%] truncate rounded-xl border border-white/40 px-3 py-2 text-sm font-semibold">
          👤 {me?.name} · {PUESTO_INFO[puesto].title}
        </button>
      </header>
      <UpdateBanner />
      {cantina?.practice && (
        <div className="bg-yellow-300 px-3 py-2 text-center text-sm font-bold text-ink">🧪 MODO PRÁCTICA · lo que cargues no cuenta en ventas ni en la caja</div>
      )}

      <main className={`mx-auto max-w-5xl px-3 pt-4 ${tabs.length > 1 ? 'pb-28' : 'pb-8'}`}>
        {!installHidden && <InstallCard onDismiss={() => setInstallHidden(true)} />}
        <SoundBanner nagIfOff={puesto === 'cocina' && current.id === 'cocina'} />
        {me && !me.active ? <p className="py-10 text-center font-semibold text-bad">Tu usuario está desactivado. Hablá con una organizadora.</p> : current.el}
      </main>

      {tabs.length > 1 && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex max-w-5xl">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative flex min-w-0 flex-1 flex-col items-center border-t-4 px-0.5 pt-1.5 pb-2 font-bold ${current.id === t.id ? 'border-brand text-brand' : 'border-transparent text-mut'}`}
              >
                <span className="text-xl leading-tight" aria-hidden>
                  {t.icon}
                </span>
                <span className="w-full truncate text-[11px] sm:text-sm">{t.label}</span>
                {t.badge ? <span className="absolute top-0.5 right-[calc(50%-1.9rem)] min-w-5 rounded-full bg-warn px-1.5 text-xs text-white">{t.badge}</span> : null}
              </button>
            ))}
          </div>
        </nav>
      )}

      <UserSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        puesto={puesto}
        onPuesto={onPuesto}
        onLeave={onLeave}
        awake={awake}
        onAwake={setAwake}
        onHelp={() => {
          setMenuOpen(false);
          setHelpOpen(true);
        }}
        onInstall={() => {
          setMenuOpen(false);
          setInstallHidden(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      <HelpSheet open={helpOpen} onClose={() => setHelpOpen(false)} puesto={puesto} mozoCobra={mozoCobra} />
    </div>
  );
}

/**
 * La caja mantiene publicado el menú para clientes (nombre, WhatsApp, productos, precios, agotados).
 * Solo escribe cuando cambió lo que ven los clientes, unos segundos después del último cambio (los pedidos
 * que entran todo el tiempo no lo demoran: el efecto depende solo del contenido del menú).
 */
function usePublishPublicMenu(enabled: boolean) {
  const { session, cantina, products, isOut, sync } = useCantina();
  const last = useRef('');
  const key =
    enabled && cantina && sync.connected && !cantina.practice
      ? JSON.stringify({
          name: cantina.name,
          whatsapp: cantina.whatsapp,
          items: products
            .filter((p) => p.active && p.price > 0)
            .sort(productComparator(cantina.catOrder))
            .slice(0, 300)
            .map((p) => ({ id: p.id, n: p.name, p: p.price, c: p.cat, o: isOut(p), ...(p.desc ? { d: p.desc } : {}) })),
        })
      : '';
  useEffect(() => {
    if (!key || key === last.current) return;
    const t = setTimeout(() => {
      publishPublicMenu(session.cid, JSON.parse(key) as PublicMenu)
        .then(() => {
          last.current = key;
        })
        .catch(() => undefined);
    }, 2500);
    return () => clearTimeout(t);
  }, [key, session.cid]);
}

function UserSheet({
  open,
  onClose,
  puesto,
  onPuesto,
  onLeave,
  onHelp,
  onInstall,
  awake,
  onAwake,
}: {
  open: boolean;
  onClose: () => void;
  puesto: Puesto;
  onPuesto: (p: Puesto) => void;
  onLeave: () => void;
  awake: boolean;
  onAwake: (on: boolean) => void;
  onHelp: () => void;
  onInstall: () => void;
}) {
  const { session, me, sync, cantina } = useCantina();
  const sound = useSoundState().on;
  const [busy, setBusy] = useState(false);
  const [falta, setFalta] = useState(false);
  if (!me) return null;

  async function leave() {
    // salir con cambios sin subir los perdería: esos cambios quedan atados a esta sesión
    if (sync.pending > 0) return notify(`Hay ${plural(sync.pending, 'cambio', 'cambios')} sin subir. Esperá a tener señal antes de salir, si no se pierden.`, 'warn');
    if (!sync.connected) return notify('Para salir hace falta señal.', 'warn');
    if (!(await askConfirm('¿Salir de la cantina en este celular? Se borra todo lo de la app en este celular. Para volver a entrar vas a necesitar tu link y tu PIN.', { ok: 'Salir', danger: true }))) return;
    setBusy(true);
    try {
      await leaveCantina(session.cid);
      onLeave();
    } catch (e) {
      notify((e as Error).message, 'warn');
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={me.name}>
      <p className="text-mut">
        {ROLE_LABEL[me.role]} · tus pedidos salen con la letra <b className="text-ink">{me.letter}</b>
      </p>
      <p className="mt-4 mb-2 text-sm font-bold tracking-wide text-mut uppercase">Puesto</p>
      <div className="grid grid-cols-2 gap-2">
        {puestosFor(me.role, cantina?.kitchenScreen !== false).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              onPuesto(p);
              onClose();
            }}
            className={`rounded-2xl border-2 p-3 font-bold ${p === puesto ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}
          >
            {PUESTO_INFO[p].icon} {PUESTO_INFO[p].title}
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-2">
        <Btn variant="ghost" onClick={onHelp}>
          ❓ Cómo se usa
        </Btn>
        <Btn variant="ghost" onClick={onInstall}>
          📲 Instalar la app
        </Btn>
        <Btn variant="ghost" onClick={() => setFalta(true)}>
          📝 Avisar que falta algo
        </Btn>
        <div className="grid grid-cols-2 gap-2">
          <Btn variant="ghost" onClick={() => setSound(!sound)}>
            {sound ? '🔔 Sonido activado' : '🔕 Sonido apagado'}
          </Btn>
          <Btn variant="ghost" onClick={() => void probarSonido()}>
            🔊 Probar el sonido
          </Btn>
        </div>
        {'wakeLock' in navigator && (
          <Btn variant="ghost" onClick={() => onAwake(!awake)}>
            {awake ? '☀️ Pantalla siempre prendida' : '🌙 La pantalla se apaga sola'}
          </Btn>
        )}
        <Btn variant="gray" onClick={() => void leave()} disabled={busy}>
          Salir / cambiar de usuario
        </Btn>
      </div>
      <p className="mt-6 text-center text-sm text-mut">
        {sync.connected ? 'Conectado' : 'Sin conexión'} · {plural(sync.pending, 'cambio', 'cambios')} sin subir · {__APP_VERSION__}
      </p>
      <FaltanteSheet open={falta} onClose={() => setFalta(false)} />
    </Sheet>
  );
}

/**
 * Cocina: suena con cada pedido nuevo (que ya pasó por coordinación, si hay). Coordinación: suena con cada
 * pedido para mandar. Caja: suena cuando una mesa pide la cuenta. Quien tomó un pedido: suena cuando está listo.
 */
function useOrderAlerts(puesto: Puesto) {
  const { me, orders, sync, cantina, tabs, payments } = useCantina();
  const prevCash = useRef<Set<string> | null>(null);
  const prevNew = useRef<Set<string> | null>(null);
  const prevBills = useRef<Set<string> | null>(null);
  const prevReady = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!me || !sync.loaded) return;
    if (puesto === 'cocina' || puesto === 'coordinacion') {
      const incoming =
        puesto === 'cocina'
          ? orders.filter((o) => o.kitchen && !o.done && orderStatus(o) === 'nuevo' && !waitsCoord(o, cantina))
          : orders.filter((o) => waitsCoord(o, cantina));
      const ids = new Set(incoming.map((o) => o.id));
      if (prevNew.current && [...ids].some((id) => !prevNew.current!.has(id))) beep(3);
      prevNew.current = ids;
      if (puesto === 'cocina') return;
    }
    if (puesto === 'caja') {
      const asked = new Set(tabs.filter((t) => t.billAt).map((t) => `${t.key}:${t.billAt}`));
      if (prevBills.current) {
        const fresh = tabs.filter((t) => t.billAt && !prevBills.current!.has(`${t.key}:${t.billAt}`));
        if (fresh.length) {
          beep(2);
          notify(`🧾 Piden la cuenta: ${fresh.map((t) => t.label).join(', ')}`, 'ok');
        }
      }
      prevBills.current = asked;
    }
    const ready = orders.filter((o) => (puesto === 'coordinacion' || o.by === me.id) && o.kitchen && orderStatus(o) === 'listo');
    if (prevReady.current) {
      const fresh = ready.filter((o) => !prevReady.current!.has(o.id));
      if (fresh.length) {
        beep();
        notify(`✅ LISTO para entregar: ${fresh.map((o) => `${lugarLabel(o)} (${o.code})`).join(', ')}`, 'ok');
      }
    }
    prevReady.current = new Set(ready.map((o) => o.id));
  }, [orders, me, sync.loaded, puesto, cantina, tabs]);

  // La plata (no avisa al cargar, ni por lo que cobró uno mismo):
  // - Caja: un mozo cobró en efectivo (te lo tiene que rendir) o por transferencia (fijate que haya llegado).
  // - Quien cobró: la Caja confirmó que recibió su efectivo.
  useEffect(() => {
    if (!me || !sync.loaded) return;
    const practice = cantina?.practice === true;
    const fresh = (list: Payment[]) => {
      return prevCash.current ? list.filter((p) => !prevCash.current!.has(p.id)) : [];
    };
    let list: Payment[];
    if (puesto === 'caja') {
      list = [...pendingCash(payments, practice), ...unverifiedPayments(payments, practice)].filter((p) => p.by !== me.id);
      const nuevos = fresh(list);
      if (nuevos.length) {
        beep(2);
        for (const p of nuevos) {
          if (p.method === 'efectivo') notify(`💵 ${p.byName} cobró ${p.label} en efectivo: ${money(p.amount)}. Te lo tiene que rendir.`, 'ok');
          else notify(`🏦 ${p.byName} cobró ${p.label} por transferencia: ${money(p.amount)}. Fijate que haya llegado.`, 'ok');
        }
      }
    } else {
      list = payments.filter((p) => p.by === me.id && p.aRendir === true && p.rendidoAt && !p.voidedAt && (p.practice === true) === practice);
      const nuevos = fresh(list);
      if (nuevos.length) {
        beep(1);
        notify(`✔ La Caja recibió tu efectivo: ${money(nuevos.reduce((s, p) => s + p.amount, 0))}`, 'ok');
      }
    }
    prevCash.current = new Set(list.map((p) => p.id));
  }, [payments, me, sync.loaded, puesto, cantina?.practice]);
}

/** Tareas de fondo: mantener habilitado el audio (cada toque lo reactiva) y corregir la hora del celular. */
function useBackgroundChores() {
  useEffect(() => {
    const stopAudio = watchAudio();
    const check = () =>
      void syncClock().then((offset) => {
        if (offset !== null && Math.abs(offset) > SKEW_WARNING_MS) {
          notify('⚠ La hora de este celular está desfasada. Activá "fecha y hora automáticas" en Ajustes para que los pedidos no se mezclen.', 'warn');
        }
      });
    check();
    const id = setInterval(check, 10 * 60_000);
    return () => {
      stopAudio();
      clearInterval(id);
    };
  }, []);
}

/** Versión nueva disponible: se aplica cuando la persona quiere (nunca en medio de un pedido). */
function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => void reg.update(), 60 * 60_000);
    },
  });
  if (!needRefresh) return null;
  return (
    <div className="flex items-center gap-2 bg-blue px-3 py-2 text-white">
      <span className="flex-1 text-sm font-semibold">Hay una versión nueva de la app.</span>
      <button type="button" onClick={() => void updateServiceWorker(true)} className="rounded-lg bg-white px-3 py-1 font-bold text-blue">
        Actualizar
      </button>
    </div>
  );
}
