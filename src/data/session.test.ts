import { describe, expect, it } from 'vitest';
import { findInviteInText, parseInvite } from './session';

describe('link personal para entrar', () => {
  const inv = { cid: 'Ab12_x', staffId: 'St4ff1d', code: 'k3j9-a8d7f6g5' };
  const link = 'https://cantina.web.app/#/unirse/Ab12_x/St4ff1d/k3j9-a8d7f6g5';

  it('se lee del link o de un mensaje de WhatsApp pegado', () => {
    expect(parseInvite('#/unirse/Ab12_x/St4ff1d/k3j9-a8d7f6g5')).toEqual(inv);
    expect(findInviteInText(link)).toEqual(inv);
    expect(findInviteInText(`¡Hola Lucía! Abrí tu link: ${link}\n2. Poné tu PIN.`)).toEqual(inv);
  });

  it('descarta links incompletos o con caracteres raros', () => {
    expect(findInviteInText('https://cantina.web.app/')).toBeNull();
    expect(parseInvite('#/unirse/Ab12_x/k3j9-a8d7f6g5')).toBeNull(); // sin persona
    expect(parseInvite('#/unirse/Ab12_x/St4ff1d/CORTO')).toBeNull();
    expect(parseInvite('#/unirse/Ab12_x/St<ff/k3j9-a8d7f6g5')).toBeNull();
  });
});
