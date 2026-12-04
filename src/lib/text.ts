/** "1 cuenta", "3 cuentas". */
export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
