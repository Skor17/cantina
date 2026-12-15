// Ayuda para gente que no está acostumbrada a usar apps: cómo instalarla y cómo se usa cada puesto,
// en pasos cortos. La ayuda de cada puesto se abre sola la primera vez.
import type { ReactNode } from 'react';
import type { Puesto } from '../../domain/types';
import { useInstall } from '../../lib/install';
import { notify } from '../../lib/notify';
import { Btn, Sheet } from '../../ui/kit';

/** Tarjeta para instalar la app (no aparece si ya está instalada). */
export function InstallCard({ onDismiss }: { onDismiss?: () => void }) {
  const install = useInstall();
  if (install.installed) return null;
  return (
    <div className="mb-3 rounded-2xl border-2 border-blue bg-blue-50 p-3">
      <div className="flex items-start gap-2">
        <span className="text-3xl">📲</span>
        <div className="flex-1">
          <b>Instalá la app en tu celular</b>
          <p className="text-sm">Queda como un ícono, abre al toque y funciona aunque no haya señal.</p>
        </div>
        {onDismiss && (
          <button type="button" aria-label="Ocultar" onClick={onDismiss} className="h-9 w-9 text-xl text-mut">
            ✕
          </button>
        )}
      </div>
      {install.canPrompt ? (
        <Btn
          variant="blue"
          className="mt-2 w-full"
          onClick={() => void install.prompt().then((ok) => ok && notify('✔ ¡Listo! Ya tenés la app instalada', 'ok'))}
        >
          Instalar
        </Btn>
      ) : install.ios ? (
        <ol className="mt-2 ml-5 list-decimal text-sm">
          <li>
            Abrí este link en <b>Safari</b>.
          </li>
          <li>
            Tocá <b>Compartir</b> (el cuadrado con la flecha <span aria-hidden>⬆️</span>, abajo).
          </li>
          <li>
            Bajá y tocá <b>"Agregar a inicio"</b> y después <b>"Agregar"</b>.
          </li>
          <li>Abrí la app desde el ícono nuevo. Si te pide entrar de nuevo, copiá tu link del mensaje de WhatsApp y pegalo donde dice.</li>
        </ol>
      ) : (
        <ol className="mt-2 ml-5 list-decimal text-sm">
          <li>
            Tocá los <b>tres puntitos ⋮</b> de arriba a la derecha del navegador.
          </li>
          <li>
            Tocá <b>"Instalar app"</b> o <b>"Agregar a la pantalla principal"</b>.
          </li>
          <li>Abrí la app desde el ícono nuevo.</li>
        </ol>
      )}
    </div>
  );
}

const MESAS_SIN_COBRO: Array<[string, ReactNode]> = [
  ['🪑', <>Cuando se sienta gente, tocá <b>＋ Nueva mesa</b> y poné el número de la mesa.</>],
  ['👆', <>Tocá los productos que piden. Con <b>Ver pedido</b> revisás, cambiás cantidades o agregás notas ("sin cebolla").</>],
  ['🍳', <>Tocá <b>Enviar</b>. La comida va a cocina (o a coordinación); las bebidas las llevás vos.</>],
  ['🔔', <>Cuando la comida está lista suena y aparece arriba en verde. Llevala y tocá <b>Entregado en la mesa</b>.</>],
  ['➕', <>¿Piden algo más? Entrá a la mesa y tocá <b>＋ Agregar pedido</b>.</>],
  ['🧾', <>Vos no cobrás: cuando la mesa pide la cuenta, entrá y tocá <b>Pedir la cuenta</b>. A la caja le suena y cobra ella.</>],
  ['📋', <>En <b>Mis mesas</b> ves todo lo que cargaste hoy y si ya se cobró.</>],
];

const STEPS: Record<Puesto, Array<[string, ReactNode]>> = {
  coordinacion: [
    ['📥', <>En <b>Por mandar</b> aparecen los pedidos de comida que cargan los mozos. Revisalos y tocá <b>Mandar a cocina</b>.</>],
    ['✅', <>En <b>Listos</b> está lo que la cocina terminó: cuando se lo das al mozo, tocá <b>Se lo di al mozo</b> (así el mozo ve que ya lo tiene y quién se lo dio). Si es para retirar o envío, <b>Entregado al cliente</b>.</>],
    ['🍳', <>En <b>En cocina</b> ves lo que se está preparando, en orden.</>],
    ['🧾', <><b>Cuentas pedidas</b>: las mesas que pidieron la cuenta. Avisale a la caja.</>],
    ['📦', <><b>Encargues</b>: pedidos para retirar (hoy o de días anteriores).</>],
    ['🍽️', <>También podés cargar pedidos desde <b>Mesas</b>: los tuyos van directo a cocina.</>],
    ['🕘', <>En <b>Historial</b> (abajo) están todos los pedidos del día y lo que pasó con cada uno, con la hora: quién lo tomó, cuándo salió de cocina, a quién se entregó, cómo se cobró y si se anuló. Buscá por mesa, cliente o mozo; con ◀ ▶ ves otros días. Sirve si hay un reclamo.</>],
  ],
  mesas: [
    ['🪑', <>Cuando se sienta gente, tocá <b>＋ Nueva mesa</b> y poné el número de la mesa.</>],
    ['👆', <>Tocá los productos que piden. Con <b>Ver pedido</b> revisás, cambiás cantidades o agregás notas ("sin cebolla").</>],
    ['🍳', <>Tocá <b>Enviar a cocina</b>. Las bebidas no van a cocina: las llevás vos.</>],
    ['🔔', <>Cuando la comida está lista suena y aparece arriba en verde. Llevala y tocá <b>Entregado en la mesa</b>.</>],
    ['➕', <>¿Piden algo más? Entrá a la mesa y tocá <b>＋ Agregar pedido</b>.</>],
    ['💵', <>Para cobrar: entrá a la mesa, <b>Cobrar y cerrar</b>, elegí cómo paga (si es efectivo, te calcula el vuelto).</>],
    ['📒', <>En <b>Mi caja</b> ves lo que cobraste y cuánta plata le tenés que dar a la caja. Se la das a la caja y ella la confirma (queda "✓ rendido").</>],
  ],
  cocina: [
    ['🔔', <>Los pedidos aparecen solos y suenan. Si arriba aparece un cartel amarillo de sonido, tocalo una vez.</>],
    ['🔥', <>Tocá <b>Empezar</b> cuando lo arrancás (es opcional) y <b>Listo ✔</b> cuando está para llevar: al mozo le suena.</>],
    ['📝', <>Las notas en amarillo son pedidos especiales ("sin cebolla").</>],
    ['🚫', <>¿Se terminó algo? <b>Agotados</b> y tocá el producto: deja de aparecer para pedir.</>],
    ['🧊', <>¿Falta hielo, pan, gas? <b>Avisar faltante</b> y le llega a la caja.</>],
    ['🛒', <>En la solapa <b>Cantina</b> (abajo) vendés lo del mostrador: tocá los productos, <b>Seguir</b> y cobrá (o <b>Encargue / retirar</b> para un pedido a nombre de alguien). Si el WhatsApp de pedidos está en este celular, tocá el link del mensaje (o <b>📋 Pegar pedido de WhatsApp</b>) y el pedido se carga solo. Solo se ve si la cantina te deja cobrar. Arriba, <b>📲 WhatsApp de pedidos</b>: cambiá el número si cambia el celular del mostrador.</>],
    ['💵', <>En <b>Mi caja</b> ves lo que cobraste. El efectivo se lo das a la Caja y ella lo confirma (queda "✓ rendido").</>],
  ],
  caja: [
    ['🛒', <><b>Vender</b>: tocá los productos. <b>Paga ahora</b> para una venta directa (una botella de agua), o <b>Encargue / retirar</b> para un pedido a nombre de alguien (podés poner para cuándo). Si es para llevar a la casa, elegí <b>🛵 Envío a domicilio</b> y poné dirección y teléfono.</>],
    ['🧾', <>Toda la plata entra por la caja: cuando un mozo pide la cuenta, la mesa aparece primero y en naranja. Cobrá en efectivo, transferencia o <b>A cuenta</b> (anotás nombre y teléfono).</>],
    ['📒', <><b>Anotados</b>: lo que quedó a cuenta, por persona. Desde ahí los llamás, les mandás un WhatsApp y les cobrás.</>],
    ['🏊', <><b>Ingreso extra</b> (en Vender): la pileta, entradas, alquileres… toda plata que entra y no es comida.</>],
    ['💬', <>¿Llegó un pedido por WhatsApp? Tocá el link que viene en el mensaje y se carga solo. Si no se carga (pasa en iPhone), copiá el mensaje y tocá <b>📋 Pegar pedido de WhatsApp</b>.</>],
    ['📲', <>Los pedidos para retirar o con envío aparecen arriba en "Vender": cuando están listos, <b>Avisar</b> le manda un WhatsApp al cliente (si tiene teléfono, se abre directo su chat) y <b>Cobrar</b> cuando lo retira.</>],
    ['🍽️', <>En <b>Mesas</b> ves todas las mesas abiertas y podés cobrar cualquiera.</>],
    ['💰', <>En <b>Hoy</b>: cuánto se cobró, el efectivo que tienen los mozos (cuando te lo dan, contalo y tocá <b>Recibí</b>), los gastos (anotalos), y las transferencias para marcar cuando llegan.</>],
    ['✏️', <>¿Se cargó mal cómo pagó (efectivo y era transferencia)? En <b>Hoy › Cobros</b> tocá <b>Corregir</b> y elegí cómo pagó. Lo que quede sin cobrar aparece en Hoy: tocalo para cobrarlo. Si es de otro día: <b>Más › Historial</b>.</>],
    ['🔒', <>Al final del día: <b>Hoy › Cerrar la caja</b>, contá el efectivo y te dice si cierra.</>],
    ['📦', <>En <b>Stock</b> cargás cuánto hay de lo que se controla y ves los faltantes. En <b>Más</b>: reportes, la carta (precios y el orden) y el historial de pedidos.</>],
  ],
};

const TITLE: Record<Puesto, string> = {
  mesas: 'Cómo se usa: mozo/a',
  coordinacion: 'Cómo se usa: coordinación',
  cocina: 'Cómo se usa: cocina / cantina',
  caja: 'Cómo se usa: caja',
};

export function HelpSheet({ open, onClose, puesto, mozoCobra = false }: { open: boolean; onClose: () => void; puesto: Puesto; mozoCobra?: boolean }) {
  const steps = puesto === 'mesas' && !mozoCobra ? MESAS_SIN_COBRO : STEPS[puesto];
  return (
    <Sheet open={open} onClose={onClose} title={TITLE[puesto]}>
      <ol className="grid gap-3">
        {steps.map(([icon, text], i) => (
          <li key={i} className="flex gap-3 rounded-2xl bg-white p-3">
            <span className="text-2xl" aria-hidden>
              {icon}
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <div className="mt-3 rounded-2xl bg-yellow-50 p-3 text-sm">
        <b>¿Se cortó la señal?</b> Seguí trabajando: todo se guarda en el celular y se manda solo cuando vuelve. Arriba dice cuántas cosas faltan
        subir. Mientras tanto la cocina no recibe los pedidos nuevos: usá <b>Mostrar</b> o decilo en voz alta.
      </div>
      <div className="mt-3 rounded-2xl bg-yellow-50 p-3 text-sm">
        <b>¿No suenan los avisos?</b> Tocá tu nombre arriba › <b>🔊 Probar el sonido</b>. Si no se escucha, subí el volumen del celular. Con la
        pantalla apagada o en otra app el celular no puede sonar: dejá la app abierta.
      </div>
      <Btn big className="mt-3" onClick={onClose}>
        Entendido
      </Btn>
    </Sheet>
  );
}
