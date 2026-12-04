// localStorage con try/catch: en modo incógnito o con el almacenamiento bloqueado puede fallar,
// y la app tiene que seguir andando igual.

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): void {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento: se pierde solo la comodidad, no datos de ventas (esos van a Firestore) */
  }
}

/** Pide al navegador que no borre los datos de la app (caché de pedidos pendientes incluida). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
