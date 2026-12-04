import { describe, expect, it } from 'vitest';
import { money, parseMoney } from './money';

describe('money', () => {
  it('usa punto de miles y redondea', () => {
    expect(money(0)).toBe('$0');
    expect(money(950)).toBe('$950');
    expect(money(5500)).toBe('$5.500');
    expect(money(1234567)).toBe('$1.234.567');
    expect(money(1999.6)).toBe('$2.000');
    expect(money(-300)).toBe('-$300');
  });

  it('interpreta lo que se escribe en un campo de precio', () => {
    expect(parseMoney('5.500')).toBe(5500);
    expect(parseMoney('$ 5500')).toBe(5500);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
  });
});
