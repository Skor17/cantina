// Avisar que falta algo (hielo, pan, servilletas…): le llega a la caja en Stock › Faltantes.
import { useState } from 'react';
import { addFaltante } from '../../data/actions';
import { useCantina } from '../../data/store';
import { notify } from '../../lib/notify';
import { Btn, Sheet, inputClass } from '../../ui/kit';

const QUICK = ['Hielo', 'Pan', 'Servilletas', 'Vasos', 'Gas', 'Cambio (billetes chicos)'];

export function FaltanteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, me, faltantes } = useCantina();
  const [text, setText] = useState('');

  function send(t: string) {
    if (!me || !t.trim()) return;
    addFaltante(session.cid, me, t);
    notify(`✔ Aviso enviado a la caja: falta ${t.trim().toLowerCase()}`, 'ok');
    setText('');
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title="¿Qué falta?">
      <div className="flex flex-wrap gap-2">
        {QUICK.map((q) => (
          <button key={q} type="button" onClick={() => send(q)} className="rounded-full border-2 border-line bg-white px-4 py-3 font-semibold">
            {q}
          </button>
        ))}
      </div>
      <input
        className={inputClass + ' mt-3'}
        value={text}
        maxLength={100}
        placeholder="Otra cosa…"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && send(text)}
      />
      <Btn big className="mt-3" disabled={!text.trim()} onClick={() => send(text)}>
        Avisar
      </Btn>
      {faltantes.length > 0 && (
        <p className="mt-3 text-sm text-mut">Ya avisado: {faltantes.map((f) => f.text).join(', ')}</p>
      )}
    </Sheet>
  );
}
