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

const STEPS: Record<Puesto, Array<[string, ReactNode]>> = {
  mesas: [
    ['🪑', <>Cuando se sienta gente, tocá <b>＋ Nueva mesa</b> y poné el número de la mesa.</>],
    ['👆', <>Tocá los productos que piden. Con <b>Ver pedido</b> revisás, cambiás cantidades o agregás notas ("sin cebolla").</>],
    ['🍳', <>Tocá <b>Enviar a cocina</b>. Las bebidas no van a cocina: las llevás vos.</>],
    ['🔔', <>Cuando la comida está lista suena y aparece arriba en verde. Llevala y tocá <b>Entregado</b>.</>],
    ['➕', <>¿Piden algo más? Entrá a la mesa y tocá <b>＋ Agregar pedido</b>.</>],
    ['💵', <>Para cobrar: entrá a la mesa, <b>Cobrar y cerrar</b>, elegí cómo paga (si es efectivo, te calcula el vuelto).</>],
    ['📒', <>En <b>Mi caja</b> ves lo que cobraste y cuánta plata le tenés que dar a la caja al final.</>],
  ],
  cocina: [
    ['🔔', <>Los pedidos aparecen solos y suenan. Si dice "Sonido apagado", tocá ese cartel una vez.</>],
    ['🔥', <>Tocá <b>Empezar</b> cuando lo arrancás (es opcional) y <b>Listo ✔</b> cuando está para llevar: al mozo le suena.</>],
    ['📝', <>Las notas en amarillo son pedidos especiales ("sin cebolla").</>],
    ['🚫', <>¿Se terminó algo? <b>Agotados</b> y tocá el producto: deja de aparecer para pedir.</>],
    ['🧊', <>¿Falta hielo, pan, gas? <b>Avisar faltante</b> y le llega a la caja.</>],
  ],
  caja: [
    ['🛒', <><b>Vender</b>: tocá los productos. <b>Paga ahora</b> para una venta directa (una botella de agua), o <b>Para retirar</b> para un pedido de WhatsApp a nombre de alguien.</>],
    ['💬', <>¿Llegó un pedido por WhatsApp? Tocá el link que viene en el mensaje y se carga solo. Si no se carga (pasa en iPhone), copiá el mensaje y tocá <b>📋 Pegar pedido de WhatsApp</b>.</>],
    ['📲', <>Los pedidos para retirar aparecen arriba en "Vender": cuando están listos, <b>Avisar</b> le manda un WhatsApp al cliente y <b>Cobrar</b> cuando lo retira.</>],
    ['🍽️', <>En <b>Mesas</b> ves todas las mesas abiertas y podés cobrar cualquiera.</>],
    ['💰', <>En <b>Hoy</b>: cuánto se cobró, la plata que tiene que rendir cada mozo, los gastos (anotalos), y las transferencias para marcar cuando llegan.</>],
    ['🔒', <>Al final del día: <b>Hoy › Cerrar la caja</b>, contá el efectivo y te dice si cierra.</>],
    ['📦', <>En <b>Stock</b> cargás cuánto hay de lo que se controla y ves los faltantes. En <b>Más</b>: reportes y la carta (precios).</>],
  ],
};

const TITLE: Record<Puesto, string> = { mesas: 'Cómo se usa: mozo/a', cocina: 'Cómo se usa: cocina', caja: 'Cómo se usa: caja' };

export function HelpSheet({ open, onClose, puesto }: { open: boolean; onClose: () => void; puesto: Puesto }) {
  return (
    <Sheet open={open} onClose={onClose} title={TITLE[puesto]}>
      <ol className="grid gap-3">
        {STEPS[puesto].map(([icon, text], i) => (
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
      <Btn big className="mt-3" onClick={onClose}>
        Entendido
      </Btn>
    </Sheet>
  );
}
