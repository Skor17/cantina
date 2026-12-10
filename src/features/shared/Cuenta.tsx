// La cuenta de una mesa para mostrarla al cliente: un ticket grande y fácil de leer en el celular del mozo
// o de la caja, y un QR para que el cliente la vea en su propio celular (sin instalar nada).
import { useEffect, useMemo, useState } from 'react';
import { cuentaUrl } from '../../domain/cuentaLink';
import { formatJornada, hhmm, jornadaKey } from '../../domain/jornada';
import { money } from '../../domain/money';
import { billLines } from '../../domain/tabs';
import type { Order } from '../../domain/types';
import { useCantina } from '../../data/store';
import { Sheet } from '../../ui/kit';

export function CuentaSheet({ label, orders, paid, onClose }: { label: string; orders: Order[]; paid: number; onClose: () => void }) {
  const { cantina } = useCantina();
  const lines = useMemo(() => billLines(orders), [orders]);
  const total = lines.reduce((s, l) => s + l.total, 0);
  const at = useMemo(() => Date.now(), []);
  const cantinaName = cantina?.name ?? 'Cantina';
  const url = useMemo(
    () => cuentaUrl(location.origin, { cantina: cantinaName, label, at, lines: lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price })), paid }),
    [cantinaName, label, at, lines, paid],
  );
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void import('qrcode')
      .then((QR) => QR.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'L' }))
      .then((d) => alive && setQr(d))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [url]);

  return (
    <Sheet open onClose={onClose} title={`Cuenta · ${label}`}>
      <div className="rounded-2xl bg-white p-4">
        <div className="text-center text-sm text-mut">
          {cantinaName} · {formatJornada(jornadaKey(at))} {hhmm(at)}
        </div>
        <div className="mt-2">
          {lines.map((l) => (
            <div key={`${l.name}|${l.price}`} className="flex justify-between gap-3 py-1 text-xl">
              <span>
                <b>{l.qty}×</b> {l.name}
              </span>
              <span className="tabular-nums">{money(l.total)}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between border-t-2 border-ink pt-2 text-3xl font-extrabold">
          <span>Total</span>
          <span className="tabular-nums">{money(total)}</span>
        </div>
        {paid > 0 && (
          <>
            <div className="flex justify-between text-lg text-mut">
              <span>Ya pagado</span>
              <span className="tabular-nums">{money(paid)}</span>
            </div>
            <div className="flex justify-between text-2xl font-bold">
              <span>Falta pagar</span>
              <span className="tabular-nums">{money(Math.max(0, total - paid))}</span>
            </div>
          </>
        )}
        <p className="mt-2 text-center text-sm text-mut">Es solo el detalle: se paga en la caja.</p>
      </div>
      <div className="mt-3 flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-center">
        {qr ? <img src={qr} alt="QR para ver la cuenta en el celular" className="h-56 w-56" /> : <div className="h-56 w-56 animate-pulse rounded-xl bg-line" />}
        <p className="text-sm text-mut">Si el cliente quiere, que escanee el QR con la cámara y ve la cuenta en su celular.</p>
      </div>
    </Sheet>
  );
}
