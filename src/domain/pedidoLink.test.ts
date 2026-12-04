import { describe, expect, it } from 'vitest';
import { findPedidoInText, decodePedido, encodePedido, normalizeWhatsapp, parseMenuHash, parsePedidoHash, pedidoMessage } from './pedidoLink';

describe('link de pedido por WhatsApp', () => {
  it('ida y vuelta, con tildes en el nombre', () => {
    const payload = encodePedido({ name: 'Martín Pérez', items: [{ id: 'abc123', qty: 2 }, { id: 'X_9-z', qty: 1 }] });
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodePedido(payload)).toEqual({ name: 'Martín Pérez', items: [{ id: 'abc123', qty: 2 }, { id: 'X_9-z', qty: 1 }] });
  });

  it('descarta datos manipulados: ids raros, cantidades absurdas, basura', () => {
    const evil = btoa(JSON.stringify({ n: '<img src=x onerror=alert(1)>\u0007', i: [['../../x', 1], ['ok', 1e9], ['ok2', -3], ['ok3', 1.5]] }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const p = decodePedido(evil);
    expect(p?.items).toEqual([{ id: 'ok', qty: 50 }, { id: 'ok2', qty: 1 }]);
    expect(p?.name).toBe('<img src=x onerror=alert(1)>'); // se muestra como texto (React no interpreta HTML)
    expect(decodePedido('%%%')).toBeNull();
    expect(decodePedido(btoa('no es json'))).toBeNull();
    expect(decodePedido(encodePedido({ name: 'x', items: [] }))).toBeNull();
  });

  it('reconoce las rutas del menú público y del pedido', () => {
    expect(parseMenuHash('#/menu/abc_DEF-1')).toEqual({ cid: 'abc_DEF-1' });
    expect(parseMenuHash('#/menu/abc/extra')).toBeNull();
    const payload = encodePedido({ name: 'Ana', items: [{ id: 'p1', qty: 3 }] });
    expect(parsePedidoHash(`#/pedido/c1/${payload}`)).toEqual({ cid: 'c1', pedido: { name: 'Ana', items: [{ id: 'p1', qty: 3 }] } });
    expect(parsePedidoHash('#/pedido/c1/!!!')).toBeNull();
  });

  it('arma un mensaje legible con total y link', () => {
    const msg = pedidoMessage({ cantinaName: 'Cantina G1', name: 'Juan', lines: [{ name: 'Pancho', qty: 2, price: 1500 }], link: 'https://x/#/pedido/c/p' });
    expect(msg).toContain('• 2× Pancho ($3.000)');
    expect(msg).toContain('Total: $3.000');
    expect(msg).toContain('A nombre de: Juan');
    expect(msg).toContain('https://x/#/pedido/c/p');
  });
});

describe('pedido pegado desde WhatsApp', () => {
  it('encuentra el pedido en el mensaje completo', () => {
    const link = `https://cantina.web.app/#/pedido/abc123/${encodePedido({ name: 'Juan', items: [{ id: 'p1', qty: 2 }] })}`;
    const msg = pedidoMessage({ cantinaName: 'Cantina', name: 'Juan', lines: [{ name: 'Pancho', qty: 2, price: 1500 }], link });
    expect(findPedidoInText(msg)).toEqual({ cid: 'abc123', pedido: { name: 'Juan', items: [{ id: 'p1', qty: 2 }] } });
    expect(findPedidoInText('hola, ¿tienen panchos?')).toBeNull();
  });
});

describe('número de WhatsApp', () => {
  it('lleva los formatos comunes a 549 + característica + número', () => {
    expect(normalizeWhatsapp('+54 9 11 2233-4455')).toBe('5491122334455');
    expect(normalizeWhatsapp('11 2233 4455')).toBe('5491122334455');
    expect(normalizeWhatsapp('011 2233 4455')).toBe('5491122334455');
    expect(normalizeWhatsapp('54 351 555 1234')).toBe('5493515551234');
    expect(normalizeWhatsapp('5491122334455')).toBe('5491122334455');
  });
});
