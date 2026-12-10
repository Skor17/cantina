// Componentes base: botones grandes (se usan con una mano y apurados), panel inferior y avisos.
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { onAsk, type AskRequest } from '../lib/ask';
import { onNotify, type NotifyKind } from '../lib/notify';

type Variant = 'primary' | 'ok' | 'warn' | 'blue' | 'gray' | 'danger' | 'ghost';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-brand text-white',
  ok: 'bg-ok text-white',
  warn: 'bg-warn text-white',
  blue: 'bg-blue text-white',
  gray: 'bg-gray-500 text-white',
  danger: 'bg-bad text-white',
  ghost: 'bg-white text-ink border-2 border-line',
};

export function Btn({ variant = 'primary', big = false, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; big?: boolean }) {
  const size = big ? 'w-full py-4 text-xl' : 'px-4 py-3 text-base';
  return (
    <button
      type="button"
      className={`${VARIANT[variant]} ${size} min-h-12 rounded-2xl font-bold transition-transform active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...rest}
    />
  );
}

/** Panel que sube desde abajo (carrito, cobro, edición). */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-bg px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 -mx-4 mb-2 flex items-center justify-between bg-bg px-4 py-1">
          <h2 className="text-xl font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="h-12 w-12 rounded-full text-2xl text-mut active:bg-black/5">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mt-5 mb-2 text-sm font-bold tracking-wide text-mut uppercase">{children}</h2>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-6 text-center text-mut">{children}</div>;
}

const TOAST_STYLE: Record<NotifyKind, string> = { ok: 'bg-ok', warn: 'bg-bad', info: 'bg-ink' };

/** Avisos breves arriba de la pantalla (no tapan el carrito ni los botones de cobro); no bloquean. */
export function Toasts() {
  const [toast, setToast] = useState<{ msg: string; kind: NotifyKind; id: number } | null>(null);
  useEffect(
    () =>
      onNotify((msg, kind) => {
        setToast({ msg, kind, id: Date.now() });
      }),
    [],
  );
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === 'warn' ? 8000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      onClick={() => setToast(null)}
      className={`${TOAST_STYLE[toast.kind]} fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] z-50 mx-auto max-w-lg rounded-2xl px-4 py-3 text-base font-semibold text-white shadow-2xl`}
    >
      {toast.msg}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-xs font-bold tracking-wide text-mut uppercase">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  'w-full rounded-xl border-2 border-line bg-white px-3 py-3 text-lg outline-none focus:border-blue disabled:bg-gray-100';

/** La pregunta "¿Seguro?" / "Escribí…" de la app (ver lib/ask). Va arriba de todo, incluso de los paneles. */
export function AskDialog() {
  const [req, setReq] = useState<AskRequest | null>(null);
  const [text, setText] = useState('');
  useEffect(
    () =>
      onAsk((r) => {
        setReq((prev) => {
          prev?.resolve(null); // si había otra pregunta abierta, cuenta como cancelada
          return r;
        });
        setText(r.input?.value ?? '');
      }),
    [],
  );
  if (!req) return null;
  const answer = (ok: boolean) => {
    req.resolve(ok ? (req.input ? text : '') : null);
    setReq(null);
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={() => answer(false)}>
      <div role="alertdialog" aria-modal="true" aria-label={req.message} className="w-full max-w-md rounded-3xl bg-bg p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="text-lg font-semibold whitespace-pre-line">{req.message}</p>
        {req.input && (
          <input
            autoFocus
            className={inputClass + ' mt-3'}
            value={text}
            placeholder={req.input.placeholder}
            aria-label={req.message}
            maxLength={60}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && answer(true)}
          />
        )}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Btn variant="ghost" onClick={() => answer(false)}>
            {req.cancel}
          </Btn>
          <Btn variant={req.danger ? 'danger' : 'primary'} onClick={() => answer(true)} autoFocus={!req.input}>
            {req.ok}
          </Btn>
        </div>
      </div>
    </div>
  );
}
