// Cobrar: medio de pago, con cuánto paga y vuelto. Se puede dividir (una parte en efectivo y el resto
// por transferencia, por ejemplo). Lo usan el cierre de mesa, los pedidos para retirar y la venta en caja.
import { useState } from 'react';
import { money } from '../../domain/money';
import { METHOD_LABEL, METHODS, changeFor, suggestCash } from '../../domain/payments';
import type { PayMethod } from '../../domain/types';
import type { PaymentPart } from '../../data/actions';
import { useCantina } from '../../data/store';
import { Btn, inputClass } from '../../ui/kit';

const ICON: Record<PayMethod, string> = { efectivo: '💵', transferencia: '🏦', mp: '📱' };

export function PayPanel({ amount, confirmLabel, onConfirm }: { amount: number; confirmLabel: string; onConfirm: (parts: PaymentPart[]) => void }) {
  const { cantina } = useCantina();
  const [parts, setParts] = useState<PaymentPart[]>([]);
  const [method, setMethod] = useState<PayMethod>('efectivo');
  const [receivedText, setReceivedText] = useState('');
  const [splitting, setSplitting] = useState(false);
  const [partText, setPartText] = useState('');

  const paidParts = parts.reduce((s, p) => s + p.amount, 0);
  const rest = Math.max(0, amount - paidParts);
  const partAmount = splitting ? Math.min(rest, Number(partText) || 0) : rest;
  const received = receivedText ? Number(receivedText) : null;
  const short = method === 'efectivo' && received !== null && received < partAmount;

  function current(): PaymentPart | null {
    if (partAmount <= 0 || short) return null;
    return { amount: partAmount, method, ...(method === 'efectivo' ? { received: received ?? partAmount } : {}) };
  }

  function addPart() {
    const p = current();
    if (!p) return;
    setParts((list) => [...list, p]);
    setPartText('');
    setReceivedText('');
    setSplitting(false);
  }

  function confirm() {
    const p = current();
    const all = p ? [...parts, p] : parts;
    if (all.reduce((s, x) => s + x.amount, 0) < amount) return;
    onConfirm(all);
  }

  return (
    <div>
      <div className="mb-3 text-center">
        <div className="text-4xl font-extrabold">{money(rest)}</div>
        {parts.length > 0 && <div className="text-sm text-mut">de {money(amount)} en total</div>}
      </div>

      {parts.length > 0 && (
        <div className="mb-3 grid gap-1 rounded-2xl bg-white p-2">
          {parts.map((p, i) => (
            <div key={i} className="flex items-center justify-between">
              <span>
                {ICON[p.method]} {METHOD_LABEL[p.method]}
              </span>
              <span className="flex items-center gap-2 font-bold">
                {money(p.amount)}
                <button type="button" aria-label="Quitar" onClick={() => setParts((l) => l.filter((_, j) => j !== i))} className="h-9 w-9 text-mut">
                  ✕
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {rest > 0 && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`min-h-16 rounded-2xl border-2 p-2 font-bold ${method === m ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}
              >
                {ICON[m]}
                <div className="text-sm">{METHOD_LABEL[m]}</div>
              </button>
            ))}
          </div>

          {splitting && (
            <input
              inputMode="numeric"
              autoFocus
              className={inputClass + ' mt-3'}
              placeholder={`¿Cuánto paga con ${METHOD_LABEL[method].toLowerCase()}?`}
              value={partText}
              onChange={(e) => setPartText(e.target.value.replace(/\D/g, '').slice(0, 8))}
            />
          )}

          {method === 'efectivo' ? (
            <div className="mt-3">
              <p className="mb-2 font-semibold">¿Con cuánto paga?</p>
              <div className="flex flex-wrap gap-2">
                <Btn variant={receivedText === '' ? 'blue' : 'ghost'} onClick={() => setReceivedText('')}>
                  Justo
                </Btn>
                {suggestCash(partAmount).map((v) => (
                  <Btn key={v} variant={received === v ? 'blue' : 'ghost'} onClick={() => setReceivedText(String(v))}>
                    {money(v)}
                  </Btn>
                ))}
              </div>
              <input
                inputMode="numeric"
                className={inputClass + ' mt-2'}
                placeholder="Otro monto"
                value={receivedText}
                onChange={(e) => setReceivedText(e.target.value.replace(/\D/g, '').slice(0, 8))}
              />
              {received !== null && partAmount > 0 && (
                <div className={`mt-3 rounded-2xl p-3 text-center text-2xl font-extrabold ${short ? 'bg-red-100 text-bad' : 'bg-green-100 text-ok'}`}>
                  {short ? `Faltan ${money(partAmount - received)}` : `Vuelto: ${money(changeFor(partAmount, received))}`}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-3 rounded-2xl bg-white p-3">
              {cantina?.alias ? (
                <>
                  <p className="text-mut">Alias para transferir:</p>
                  <p className="text-2xl font-extrabold break-all">{cantina.alias}</p>
                </>
              ) : (
                <p className="text-mut">Cargá el alias en Más › Ajustes para mostrarlo acá.</p>
              )}
              <p className="mt-2 font-semibold">Confirmá que la plata llegó antes de cobrar.</p>
            </div>
          )}

          {splitting ? (
            <Btn variant="blue" className="mt-3 w-full" disabled={!current()} onClick={addPart}>
              Agregar esta parte
            </Btn>
          ) : (
            <button type="button" onClick={() => setSplitting(true)} className="mt-3 text-sm font-semibold text-blue">
              Pagan una parte con otro medio
            </button>
          )}
        </>
      )}

      <Btn big className="mt-4" disabled={splitting || (rest > 0 && !current())} onClick={confirm}>
        {confirmLabel}
      </Btn>
    </div>
  );
}
