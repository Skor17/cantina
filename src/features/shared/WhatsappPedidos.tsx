// Botón "WhatsApp de pedidos" de la solapa Cantina (arriba, junto a "Pegar pedido de WhatsApp"): quien atiende el mostrador puede cambiar el número
// adonde les llegan los pedidos que los clientes arman con la carta (lo demás de Ajustes es de Administración).
import { useState } from 'react';
import { saveWhatsapp } from '../../data/actions';
import { useCantina } from '../../data/store';
import { normalizeWhatsapp } from '../../domain/pedidoLink';
import { notify } from '../../lib/notify';
import { Btn, Field, Sheet, inputClass } from '../../ui/kit';

const AYUDA = 'Es el número adonde les llega a los clientes el pedido que arman con la carta (QR). Cambialo si cambia el celular del mostrador.';

/** "5493436337165" → "+54 9 343 633-7165" (si no tiene el formato argentino, lo muestra con +). */
function pretty(n: string): string {
  const ba = /^54911(\d{4})(\d{4})$/.exec(n); // Buenos Aires: 11 xxxx-xxxx
  if (ba) return `+54 9 11 ${ba[1]}-${ba[2]}`;
  const m = /^549(\d{3})(\d{3})(\d{4})$/.exec(n);
  return m ? `+54 9 ${m[1]} ${m[2]}-${m[3]}` : `+${n}`;
}

export function WhatsappPedidos() {
  const { session, cantina } = useCantina();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const current = cantina?.whatsapp ?? '';
  const wa = normalizeWhatsapp(value);

  function save() {
    if (wa !== current) void saveWhatsapp(session.cid, wa);
    setOpen(false);
    notify(wa ? `✔ WhatsApp de pedidos guardado: ${pretty(wa)}` : '✔ WhatsApp de pedidos borrado', 'ok');
  }

  return (
    <>
      <Btn
        variant="ghost"
        onClick={() => {
          setValue(current);
          setOpen(true);
        }}
      >
        📲 WhatsApp de pedidos
      </Btn>
      <Sheet open={open} onClose={() => setOpen(false)} title="WhatsApp de pedidos">
        <div className="mb-3 rounded-2xl bg-white p-3">
          <p className="font-bold">Ahora: {current ? pretty(current) : <span className="text-mut">todavía no hay un WhatsApp cargado</span>}</p>
          {current && (
            <a className="mt-1 inline-block font-semibold text-blue" href={`https://wa.me/${current}`} target="_blank" rel="noreferrer">
              Probar
            </a>
          )}
        </div>
        <p className="mb-3 text-sm text-mut">{AYUDA}</p>
        <Field label="WhatsApp donde reciben pedidos (con característica)">
          <input className={inputClass} inputMode="tel" value={value} maxLength={25} onChange={(e) => setValue(e.target.value)} placeholder="ej: 11 2233 4455" />
        </Field>
        {wa && (
          <p className="mt-2 text-sm text-mut">
            Se va a usar: +{wa} ·{' '}
            <a className="font-semibold text-blue" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
              Probar (tiene que abrir el chat correcto)
            </a>
          </p>
        )}
        <div className="mt-4">
          <Btn big onClick={save}>
            Guardar
          </Btn>
        </div>
      </Sheet>
    </>
  );
}
