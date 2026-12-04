// Avisos breves (toasts) desde cualquier parte del código, incluida la capa de datos.
export type NotifyKind = 'ok' | 'warn' | 'info';
type Listener = (message: string, kind: NotifyKind) => void;

const listeners = new Set<Listener>();

export function notify(message: string, kind: NotifyKind = 'info'): void {
  listeners.forEach((l) => l(message, kind));
}

export function onNotify(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
