// Cobrar: efectivo (con vuelto), transferencia o a cuenta (queda anotado con nombre y teléfono y se cobra
// después, en Anotados). Se puede dividir (una parte en efectivo y el resto a cuenta, por ejemplo).
// Lo usan el cierre de mesa, los pedidos para retirar, la venta en caja y los ingresos extra.
import { useState } from 'react';
import { money } from '../../domain/money';
import { METHOD_ICON, METHOD_LABEL, METHODS, changeFor, suggestCash } from '../../domain/payments';
import type { PayMethod } from '../../domain/types';
import type { PaymentPart } from '../../data/actions';
import { useCantina } from '../../data/store';
import { Btn, inputClass } from '../../ui/kit';

export function PayPanel({
  amount,
  confirmLabel,
  onConfirm,
  methods = METHODS,
  defaultDeudor = '',
}: {
  amount: number;
  confirmLabel: string;
  onConfirm: (parts: PaymentPart[]) => void;
  /** Medios que se ofrecen (para cobrar una deuda, solo plata). */
  methods?: PayMethod[];
  /** Nombre sugerido para "a cuenta" (ej. el del pedido para retirar). */
  defaultDeudor?: string;
}) {
  const { cantina } = useCantina();
  const [parts, setParts] = useState<PaymentPart[]>([]);
  const [method, setMethod] = useState<PayMethod>(methods[0] ?? 'efectivo');
  const [receivedText, setReceivedText] = useState('');
  const [splitting, setSplitting] = useState(false);
  const [partText, setPartText] = useState('');
  const [deudor, setDeudor] = useState(defaultDeudor);
  const [tel, setTel] = useState('');

  const paidParts = parts.reduce((s, p) => s + p.amount, 0);
  const rest = Math.max(0, amount - paidParts);
  const partAmount = splitting ? Math.min(rest, Number(partText) || 0) : rest;
  const received = receivedText ? Number(receivedText) : null;
  const short = method === 'efectivo' && received !== null && received < partAmount;
  const debtOk = method !== 'cuenta' || (deudor.trim().length > 0 && tel.replace(/\D/g, '').length >= 6);

  function current(): PaymentPart | null {
    if (partAmount <= 0 || short || !debtOk) return null;
    if (method === 'cuenta') return { amount: partAmount, method, deudor: deudor.trim(), tel: tel.trim() };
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
                {METHOD_ICON[p.method]} {METHOD_LABEL[p.method]}
                {p.deudor ? ` · ${p.deudor}` : ''}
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
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${methods.length}, minmax(0, 1fr))` }}>
            {methods.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`min-h-16 rounded-2xl border-2 p-2 font-bold ${method === m ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}
              >
                {METHOD_ICON[m]}
                <div className="text-sm">{METHOD_LABEL[m]}</div>
              </button>
            ))}
          </div>

          {splitting && (
            <input
              inputMode="numeric"
              autoFocus
              className={inputClass + ' mt-3'}
              placeholder={`¿Cuánto ${method === 'cuenta' ? 'queda a cuenta' : `paga con ${METHOD_LABEL[method].toLowerCase()}`}?`}
              value={partText}
              onChange={(e) => setPartText(e.target.value.replace(/\D/g, '').slice(0, 8))}
            />
          )}

          {method === 'efectivo' && (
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
          )}

          {(method === 'transferencia' || method === 'mp') && (
            <div className="mt-3 rounded-2xl bg-white p-3">
              {cantina?.alias ? (
                <>
                  <p className="text-mut">Alias para transferir (o pagar con Mercado Pago):</p>
                  <p className="text-2xl font-extrabold break-all">{cantina.alias}</p>
                </>
              ) : (
                <p className="text-mut">Cargá el alias en Más › Ajustes para mostrarlo acá.</p>
              )}
              <p className="mt-2 font-semibold">Confirmá que la plata llegó antes de cobrar.</p>
            </div>
          )}

          {method === 'cuenta' && (
            <div className="mt-3 grid gap-2 rounded-2xl border-2 border-amarillo bg-yellow-50 p-3">
              <p className="font-semibold">📒 Queda anotado. Se cobra cuando pague (en Anotados).</p>
              <input className={inputClass} value={deudor} maxLength={40} onChange={(e) => setDeudor(e.target.value)} placeholder="Nombre y apellido" aria-label="Nombre de quien queda debiendo" />
              <input
                className={inputClass}
                inputMode="tel"
                value={tel}
                maxLength={25}
                onChange={(e) => setTel(e.target.value.replace(/[^\d\s+-]/g, ''))}
                placeholder="Teléfono (ej: 343 501 8450)"
                aria-label="Teléfono de quien queda debiendo"
              />
              {!debtOk && <p className="text-sm text-mut">Para anotar a cuenta hacen falta el nombre y el teléfono.</p>}
            </div>
          )}

          {splitting ? (
            <Btn variant="blue" className="mt-3 w-full" disabled={!current()} onClick={addPart}>
              Agregar esta parte
            </Btn>
          ) : (
            methods.length > 1 && (
              <Btn variant="ghost" className="mt-3 w-full border-2 border-ink font-bold" onClick={() => setSplitting(true)}>
                ➕ Pagan una parte con otro medio
                <span className="block text-sm font-normal text-mut">ej: mitad efectivo y mitad transferencia</span>
              </Btn>
            )
          )}
        </>
      )}

      <Btn big className="mt-4" disabled={splitting || (rest > 0 && !current())} onClick={confirm}>
        {confirmLabel}
      </Btn>
    </div>
  );
}
