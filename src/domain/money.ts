// Formato de plata argentino ($5.500), sin depender de la configuración regional del navegador.

export function money(n: number): string {
  const v = Math.round(n);
  const digits = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-$' : '$') + digits;
}

/** Interpreta lo que se escribe en un campo de precio ("5.500", "$ 5500") → 5500. Vacío o inválido → null. */
export function parseMoney(input: string): number | null {
  const digits = input.replace(/[^\d]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : null;
}
