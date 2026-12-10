import { describe, expect, it } from 'vitest';
import { decodeCuenta, encodeCuenta, parseCuentaHash, type CuentaLink } from './cuentaLink';
import { toBase64Url } from './pedidoLink';

const base: CuentaLink = {
  cantina: 'Cantina Poli',
  label: 'Mesa 5',
  at: 1_800_000_000_000,
  lines: [{ name: 'Pizza común ½', qty: 2, price: 9000 }, { name: 'Pepsi lata', qty: 1, price: 1700 }],
  paid: 5000,
};
const raw = (o: unknown) => toBase64Url(JSON.stringify(o));

describe('link de la cuenta', () => {
  it('va y vuelve igual (con tildes y símbolos)', () => {
    expect(decodeCuenta(encodeCuenta(base))).toEqual(base);
  });

  it('el hash se reconoce', () => {
    const p = encodeCuenta(base);
    expect(parseCuentaHash(`#/cuenta/${p}`)).toEqual({ raw: p });
    expect(parseCuentaHash('#/menu/abc')).toBeNull();
  });

  it('descarta lo raro', () => {
    expect(decodeCuenta('')).toBeNull();
    expect(decodeCuenta('no es base64!')).toBeNull();
    expect(decodeCuenta(raw([1, 2]))).toBeNull();
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: [], p: 0 }))).toBeNull(); // sin renglones
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: [['a', 0, 5]], p: 0 }))).toBeNull(); // cantidad 0
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: [['a', 1000, 5]], p: 0 }))).toBeNull();
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: [['a', 1, -5]], p: 0 }))).toBeNull();
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: [['a', 1, 1.5]], p: 0 }))).toBeNull();
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: [['a', 1, 20_000_000]], p: 0 }))).toBeNull();
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: [['a', 1, 5]], p: -1 }))).toBeNull();
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: [['a', 1]], p: 0 }))).toBeNull();
    const many = Array.from({ length: 61 }, () => ['a', 1, 1]);
    expect(decodeCuenta(raw({ c: 'x', l: 'y', t: 1, i: many, p: 0 }))).toBeNull();
  });

  it('limpia caracteres de control y recorta nombres largos', () => {
    const d = decodeCuenta(raw({ c: 'Can\u0000tina', l: 'Me\nsa', t: 1, i: [['A'.repeat(100) + '\u0007', 1, 5]], p: 0 }))!;
    expect(d.cantina).toBe('Cantina');
    expect(d.label).toBe('Mesa');
    expect(d.lines[0]!.name).toHaveLength(60);
  });
});
