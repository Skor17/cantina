import { useCallback, useRef, useState, type SetStateAction } from 'react';
import { readJSON, writeJSON } from './storage';

/**
 * useState que sobrevive a recargas (ej.: el pedido que se está armando no se pierde si se cierra la app).
 * Se guarda en el momento de cada cambio, no después del render: si la pantalla se cierra justo después
 * (ej. al enviar un pedido y vaciar el carrito), el cambio igual queda guardado.
 */
export function usePersisted<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => readJSON(key, initial));
  const latest = useRef(value);
  latest.current = value;
  const set = useCallback(
    (next: SetStateAction<T>) => {
      const v = typeof next === 'function' ? (next as (prev: T) => T)(latest.current) : next;
      latest.current = v;
      writeJSON(key, v);
      setValue(v);
    },
    [key],
  );
  return [value, set] as const;
}
