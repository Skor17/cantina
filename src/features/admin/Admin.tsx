// "Más": reportes, carta e historial de pedidos (caja y organizadoras); equipo y ajustes (organizadoras).
import { useEffect, useState } from 'react';
import { money, parseMoney } from '../../domain/money';
import { normalizeWhatsapp } from '../../domain/pedidoLink';
import { orderStatus } from '../../domain/orders';
import { saveSettings, sendToKitchen } from '../../data/actions';
import { useCantina } from '../../data/store';
import { notify } from '../../lib/notify';
import { usePersisted } from '../../lib/usePersisted';
import { Btn, Field, SectionTitle, inputClass } from '../../ui/kit';
import { Historial } from '../coordinacion/Historial';
import { Menu } from './Menu';
import { Reportes } from './Reportes';
import { Team } from './Team';
import { askConfirm } from '../../lib/ask';

const TABS = [
  { id: 'reportes', label: 'Reportes', admin: false },
  { id: 'menu', label: 'Carta', admin: false },
  { id: 'historial', label: 'Historial', admin: false },
  { id: 'equipo', label: 'Equipo', admin: true },
  { id: 'ajustes', label: 'Ajustes', admin: true },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function Mas() {
  const { me, staff, payments } = useCantina();
  const isAdmin = me?.role === 'admin';
  const tabs = TABS.filter((t) => isAdmin || !t.admin);
  const [stored, setTab] = usePersisted<Tab>('cantina-mas-tab', 'reportes');
  const tab = tabs.some((t) => t.id === stored) ? stored : 'reportes';
  // cantina recién creada: una guía corta de lo que falta para arrancar
  const fresh = isAdmin && staff.length <= 1 && payments.length === 0;
  return (
    <div>
      {fresh && (
        <div className="mb-3 rounded-2xl border-2 border-blue bg-blue-50 p-3">
          <b>Para arrancar:</b>
          <ol className="mt-1 ml-5 list-decimal text-sm">
            <li>Revisá la carta y los precios (Carta). Para cambiar muchos de una vez: "📄 Pegar lista de precios".</li>
            <li>Agregá a cada persona del equipo con su rol (Equipo, botón +). El PIN arranca en 1234.</li>
            <li>Mandale a cada uno su link por WhatsApp (en Equipo, 📲 Link).</li>
            <li>Cargá el alias y el WhatsApp de pedidos (Ajustes).</li>
            <li>Si quieren practicar antes, prendé el modo práctica (Ajustes).</li>
          </ol>
        </div>
      )}
      <div className="mb-3 grid gap-1 rounded-2xl bg-white p-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`min-w-0 truncate rounded-xl px-0.5 py-2 text-xs font-bold sm:text-sm ${tab === t.id ? 'bg-ink text-white' : 'text-mut'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'reportes' && <Reportes />}
      {tab === 'menu' && <Menu />}
      {tab === 'historial' && <Historial cobrar />}
      {tab === 'equipo' && <Team />}
      {tab === 'ajustes' && <Settings />}
    </div>
  );
}

export const publicMenuUrl = (cid: string) => `${location.origin}/#/menu/${cid}`;

function Settings() {
  const { session, cantina, orders, olderPickups } = useCantina();
  const [name, setName] = useState(cantina?.name ?? '');
  const [alias, setAlias] = useState(cantina?.alias ?? '');
  const [goal, setGoal] = useState(cantina?.goal ? String(cantina.goal) : '');
  const [whatsapp, setWhatsapp] = useState(cantina?.whatsapp ?? '');
  const [kitchenScreen, setKitchenScreen] = useState(cantina?.kitchenScreen !== false);
  const [cobraCaja, setCobraCaja] = useState(cantina?.cobraCaja !== false);
  const [coordina, setCoordina] = useState(cantina?.coordina === true);
  const wa = normalizeWhatsapp(whatsapp);

  function save() {
    if (!name.trim()) return notify('El nombre no puede quedar vacío.', 'warn');
    // al prender Coordinación en medio del servicio, lo que ya estaba en cocina sigue ahí (cuenta como mandado)
    if (coordina && cantina?.coordina !== true) {
      for (const o of [...orders, ...olderPickups]) if (o.kitchen && !o.coordAt && !o.voidedAt && orderStatus(o) === 'nuevo') sendToKitchen(session.cid, o);
    }
    saveSettings(session.cid, { name: name.trim(), alias: alias.trim(), goal: parseMoney(goal) ?? 0, kitchenScreen, whatsapp: wa, cobraCaja, coordina });
    notify('✔ Ajustes guardados', 'ok');
  }

  async function togglePractice() {
    const on = !cantina?.practice;
    const msg = on
      ? '¿Prender el modo práctica? Todo lo que se cargue va a quedar como práctica: no cuenta en ventas, caja ni reportes. Avisale al equipo.'
      : '¿Apagar el modo práctica? Lo de práctica desaparece de las pantallas y se vuelve a trabajar en serio.';
    if (!(await askConfirm(msg, { ok: on ? 'Prender' : 'Apagar' }))) return;
    saveSettings(session.cid, { practice: on });
    notify(on ? '🧪 Modo práctica prendido' : '✔ Modo práctica apagado: ahora todo cuenta', 'ok');
  }

  return (
    <div className="grid gap-3 pb-6">
      <Field label="Nombre de la cantina">
        <input className={inputClass} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Alias / CVU para transferencias y Mercado Pago">
        <input className={inputClass} value={alias} maxLength={80} onChange={(e) => setAlias(e.target.value)} placeholder="ej: cantina.grupo1.mp" />
      </Field>
      <Field label="WhatsApp donde reciben pedidos (con característica)">
        <input className={inputClass} inputMode="tel" value={whatsapp} maxLength={25} onChange={(e) => setWhatsapp(e.target.value)} placeholder="ej: 11 2233 4455" />
      </Field>
      {wa && (
        <p className="-mt-2 text-sm text-mut">
          Se va a usar: +{wa} ·{' '}
          <a className="font-semibold text-blue" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
            Probar (tiene que abrir el chat correcto)
          </a>
        </p>
      )}
      <Field label="Meta del viaje (se ve en Reportes › Temporada)">
        <input className={inputClass} inputMode="numeric" value={goal} onChange={(e) => setGoal(e.target.value.replace(/[^\d]/g, ''))} placeholder="$0" />
      </Field>
      {goal && <p className="-mt-2 text-sm text-mut">Meta: {money(parseMoney(goal) ?? 0)}</p>}
      <label className="flex items-center gap-3 rounded-2xl bg-white p-3">
        <input type="checkbox" checked={kitchenScreen} onChange={(e) => setKitchenScreen(e.target.checked)} className="h-6 w-6" />
        <span>
          <b>La cocina usa la app (celular o tablet en la cocina)</b>
          <span className="block text-sm text-mut">Si no, los pedidos van directo a la cuenta de la mesa y el mozo le avisa a la cocina (puede mostrarle el pedido en pantalla).</span>
        </span>
      </label>
      <label className="flex items-center gap-3 rounded-2xl bg-white p-3">
        <input type="checkbox" checked={cobraCaja} onChange={(e) => setCobraCaja(e.target.checked)} className="h-6 w-6" />
        <span>
          <b>Toda la plata entra por la caja</b>
          <span className="block text-sm text-mut">Los mozos no cobran: tocan "Pedir la cuenta" y la mesa le aparece a la caja. Si lo destildás, los mozos cobran sus mesas y después le rinden el efectivo a la caja, que lo confirma en Hoy.</span>
        </span>
      </label>
      <label className="flex items-center gap-3 rounded-2xl bg-white p-3">
        <input type="checkbox" checked={coordina} onChange={(e) => setCoordina(e.target.checked)} className="h-6 w-6" />
        <span>
          <b>Hay una persona coordinando la cocina</b>
          <span className="block text-sm text-mut">Los pedidos de comida le llegan primero a Coordinación, que los manda a preparar. Si nadie está en Coordinación, dejalo destildado.</span>
        </span>
      </label>
      <Btn big onClick={save}>
        Guardar
      </Btn>

      <SectionTitle>Menú para clientes</SectionTitle>
      <PublicMenuCard />

      <SectionTitle>Modo práctica</SectionTitle>
      <div className="rounded-2xl bg-white p-3">
        <p className="text-sm text-mut">Para aprender a usar la app antes de arrancar: se cargan pedidos, cobros y gastos de mentira que no cuentan en nada. Al apagarlo, desaparecen.</p>
        <Btn variant={cantina?.practice ? 'ok' : 'warn'} className="mt-2 w-full" onClick={() => void togglePractice()}>
          {cantina?.practice ? 'Apagar el modo práctica' : '🧪 Prender el modo práctica'}
        </Btn>
      </div>
      <p className="mt-4 text-center text-sm text-mut">Versión {__APP_VERSION__}</p>
    </div>
  );
}

/** Link y QR del menú público: los clientes ven la carta y mandan su pedido por WhatsApp. */
function PublicMenuCard() {
  const { session, cantina } = useCantina();
  const url = publicMenuUrl(session.cid);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void import('qrcode')
      .then((QR) => QR.toDataURL(url, { margin: 1, width: 480 }))
      .then((d) => alive && setQr(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [url]);

  return (
    <div className="rounded-2xl bg-white p-3">
      <p className="text-sm text-mut">
        Con este link (o el QR impreso en las mesas) los clientes ven la carta con precios y arman su pedido para retirar: les abre WhatsApp con el pedido escrito
        {cantina?.whatsapp ? '' : ' (primero cargá el WhatsApp de pedidos arriba)'}. En la caja, el link que viene en el mensaje carga el pedido solo.
      </p>
      <p className="mt-1 text-sm font-semibold text-warn">Los clientes tienen que armar el pedido desde el link o el QR de la carta. Si escriben a mano al WhatsApp, el pedido no se carga solo.</p>
      <input readOnly value={url} onFocus={(e) => e.target.select()} className={inputClass + ' mt-2 text-sm'} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Btn
          variant="blue"
          onClick={() => {
            void navigator.clipboard?.writeText(url);
            notify('✔ Link copiado', 'ok');
          }}
        >
          Copiar link
        </Btn>
        <Btn variant="ok" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Mirá la carta de ${cantina?.name ?? 'la cantina'} y pedí por WhatsApp: ${url}`)}`, '_blank', 'noopener,noreferrer')}>
          Compartir
        </Btn>
      </div>
      {qr && (
        <div className="mt-3 text-center">
          <img src={qr} alt="QR del menú para clientes" className="mx-auto w-48" />
          <a href={qr} download={`menu-${(cantina?.name ?? 'cantina').replace(/[^\w]+/g, '_')}.png`} className="mt-1 inline-block text-sm font-semibold text-blue">
            Descargar el QR para imprimir
          </a>
        </div>
      )}
    </div>
  );
}
