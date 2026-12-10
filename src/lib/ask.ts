// Preguntas "¿Seguro?" y "Escribí…" dibujadas por la app, en vez de confirm() / prompt() del navegador.
// Algunos navegadores (el de WhatsApp, Instagram, los integrados en otras apps) no muestran esas
// ventanitas y responden "Cancelar" solos: con esto la pregunta aparece siempre.
export interface AskRequest {
  id: number;
  message: string;
  /** Con `input`, pide un texto (devuelve el texto o null si cancela). */
  input?: { value: string; placeholder?: string };
  ok: string;
  cancel: string;
  danger: boolean;
  resolve: (answer: string | null) => void;
}

type Listener = (req: AskRequest) => void;
const listeners = new Set<Listener>();
let seq = 0;

export function onAsk(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function ask(req: Omit<AskRequest, 'id' | 'resolve'>): Promise<string | null> {
  return new Promise((resolve) => {
    if (!listeners.size) return resolve(null); // sin pantalla para preguntar: no se hace nada
    seq += 1;
    listeners.forEach((l) => l({ ...req, id: seq, resolve }));
  });
}

/** "¿Seguro?": true si toca el botón de aceptar. */
export async function askConfirm(message: string, opts: { ok?: string; cancel?: string; danger?: boolean } = {}): Promise<boolean> {
  const r = await ask({ message, ok: opts.ok ?? 'Sí', cancel: opts.cancel ?? 'Cancelar', danger: opts.danger ?? false });
  return r !== null;
}

/** Pide un texto: el texto escrito, o null si cancela. */
export function askText(message: string, value = '', opts: { ok?: string; placeholder?: string } = {}): Promise<string | null> {
  return ask({ message, input: { value, placeholder: opts.placeholder }, ok: opts.ok ?? 'Aceptar', cancel: 'Cancelar', danger: false });
}
