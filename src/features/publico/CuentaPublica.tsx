// La cuenta de una mesa vista por el cliente (sin login): todo viene dentro del link del QR, no se lee
// nada de la base. Es solo el detalle; se paga en la caja.
import { useMemo } from 'react';
import { decodeCuenta } from '../../domain/cuentaLink';
import { formatJornada, hhmm, jornadaKey } from '../../domain/jornada';
import { money } from '../../domain/money';
import { Logo, SLOGAN } from '../../ui/Brand';

export function CuentaPublica({ raw }: { raw: string }) {
  const c = useMemo(() => decodeCuenta(raw), [raw]);
  if (!c) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6 text-center">
        <p className="text-lg">No se pudo leer esta cuenta. Pedile al mozo que te muestre el QR de nuevo.</p>
      </main>
    );
  }
  const total = c.lines.reduce((s, l) => s + l.qty * l.price, 0);
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-3 pb-10">
      <header className="franja-bottom sticky top-0 z-20 -mx-3 flex items-center gap-3 bg-ink px-4 py-2 text-white">
        <span className="flex h-12 w-16 flex-none items-center justify-center rounded-lg bg-white p-1">
          <Logo className="max-h-full w-auto" />
        </span>
        <span className="min-w-0">
          <h1 className="truncate text-xl font-extrabold">{c.cantina || 'Cantina'}</h1>
          <span className="block text-xs text-white/80">{SLOGAN}</span>
        </span>
      </header>
      <div className="mt-4 rounded-2xl bg-white p-4">
        <h2 className="text-2xl font-extrabold">{c.label}</h2>
        <div className="text-sm text-mut">
          {formatJornada(jornadaKey(c.at))} · {hhmm(c.at)}
        </div>
        <div className="mt-3">
          {c.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-3 py-1 text-lg">
              <span>
                <b>{l.qty}×</b> {l.name}
              </span>
              <span className="tabular-nums">{money(l.qty * l.price)}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between border-t-2 border-ink pt-2 text-3xl font-extrabold">
          <span>Total</span>
          <span className="tabular-nums">{money(total)}</span>
        </div>
        {c.paid > 0 && (
          <>
            <div className="flex justify-between text-lg text-mut">
              <span>Ya pagado</span>
              <span className="tabular-nums">{money(c.paid)}</span>
            </div>
            <div className="flex justify-between text-2xl font-bold">
              <span>Falta pagar</span>
              <span className="tabular-nums">{money(Math.max(0, total - c.paid))}</span>
            </div>
          </>
        )}
      </div>
      <p className="mt-3 text-center text-mut">Es solo el detalle: se paga en la caja.</p>
    </div>
  );
}
