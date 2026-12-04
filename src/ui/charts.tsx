// Gráficos simples, sin librerías: columnas (por día, por hora), barras (productos) y medidor (meta).
// Una sola serie → un solo color (el de la marca); grillas finas; el valor de cada barra se ve al
// tocarla o pasarle el mouse, y también está en las tablas de la misma pantalla.
import { useState } from 'react';

/** "$1,2 M", "$85 mil", "$900" — para los ejes. */
export function compactMoney(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1).replace('.', ',')} M`;
  if (n >= 1000) return `$${Math.round(n / 1000)} mil`;
  return `$${Math.round(n)}`;
}

/** Marcas redondas del eje: 0 y 2–4 pasos de 1, 2 o 5 × 10ⁿ. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0];
  const raw = max / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  const ticks = [0];
  while (ticks[ticks.length - 1]! < max) ticks.push(ticks[ticks.length - 1]! + step);
  return ticks;
}

export interface Datum {
  key: string;
  /** Etiqueta corta del eje (ej. "vie 5/12", "21 h"). */
  label: string;
  value: number;
  /** Texto del aviso al tocar (ej. "viernes 5/12 · 42 pedidos"). */
  detail?: string;
}

export function ColumnChart({ data, format, title, height = 170 }: { data: Datum[]; format: (n: number) => string; title: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const ticks = niceTicks(Math.max(0, ...data.map((d) => d.value)));
  const top = ticks[ticks.length - 1] || 1;
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  // con muchas columnas, se rotulan algunas para que los textos no se pisen
  const every = Math.max(1, Math.ceil(data.length / 8));
  const h = hover === null ? null : data[hover];

  return (
    <figure className="rounded-2xl bg-white p-3" aria-label={title}>
      <figcaption className="mb-2 text-sm font-bold text-mut">{title}</figcaption>
      <div className="relative" style={{ height }}>
        {ticks.map((t) => (
          <div key={t} className="absolute inset-x-0 border-t border-gray-200" style={{ bottom: `${(t / top) * 100}%` }}>
            <span className="absolute -top-2 left-0 bg-white pr-1 text-[11px] leading-none text-mut tabular-nums">{compactMoney(t)}</span>
          </div>
        ))}
        <div className="absolute inset-y-0 right-0 left-12 flex items-end gap-[2px]">
          {data.map((d, i) => (
            <button
              key={d.key}
              type="button"
              aria-label={`${d.detail ?? d.label}: ${format(d.value)}`}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              onClick={() => setHover(i)}
              className="relative flex h-full min-w-0 flex-1 items-end justify-center outline-none"
            >
              <span
                className={`block w-full max-w-6 rounded-t-[4px] ${hover === i ? 'bg-orange-500' : 'bg-brand'}`}
                style={{ height: `${(d.value / top) * 100}%`, minHeight: d.value > 0 ? 2 : 0 }}
              />
              {i === peak && d.value > 0 && hover === null && (
                <span className="absolute left-1/2 -translate-x-1/2 text-[11px] font-bold whitespace-nowrap text-ink" style={{ bottom: `calc(${(d.value / top) * 100}% + 2px)` }}>
                  {compactMoney(d.value)}
                </span>
              )}
            </button>
          ))}
        </div>
        {h && (
          <div className="pointer-events-none absolute top-0 right-0 z-10 rounded-xl bg-ink px-3 py-2 text-white shadow-lg">
            <div className="text-base font-bold">{format(h.value)}</div>
            <div className="text-xs text-white/80">{h.detail ?? h.label}</div>
          </div>
        )}
      </div>
      <div className="mt-1 ml-12 flex gap-[2px]">
        {data.map((d, i) => (
          <span key={d.key} className="min-w-0 flex-1 truncate text-center text-[11px] text-mut">
            {i % every === 0 ? d.label : ''}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Barras horizontales ordenadas (ranking): nombre, barra y valor al final. */
export function BarList({ rows, format, title }: { rows: Array<{ key: string; label: string; value: number; sub?: string }>; format: (n: number) => string; title: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <figure className="rounded-2xl bg-white p-3" aria-label={title}>
      <figcaption className="mb-2 text-sm font-bold text-mut">{title}</figcaption>
      <div className="grid gap-1">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2" title={r.sub}>
            <span className="text-sm leading-tight break-words">{r.label}</span>
            <span className="h-4">
              <span className="block h-full rounded-r-[4px] bg-brand" style={{ width: `${(r.value / max) * 100}%`, minWidth: 2 }} />
            </span>
            <span className="text-sm font-semibold tabular-nums">{format(r.value)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

/** Medidor de avance (meta del viaje): relleno de la marca sobre una pista del mismo color, más clara. */
export function Meter({ value, goal, label }: { value: number; goal: number; label: string }) {
  const pct = goal > 0 ? Math.min(100, Math.round((value / goal) * 100)) : 0;
  return (
    <div className="rounded-2xl bg-white p-4">
      <div className="flex items-baseline justify-between">
        <span className="font-bold">{label}</span>
        <span className="text-2xl font-extrabold">{pct}%</span>
      </div>
      <div className="mt-2 h-3 rounded-full bg-orange-100" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
