import { readFacebookProfile } from './facebook-profile.js';
import { newFlow, parseFlow } from './facebook-state.js';

describe('Perfil de Facebook (A9)', () => {
  it('acepta un perfil bueno y deja el correo en minúsculas y sin espacios', () => {
    expect(readFacebookProfile({ id: '1234567890', name: 'Ana Pérez', email: ' Ana.Perez@Gmail.com ' })).toEqual({ subject: '1234567890', name: 'Ana Pérez', email: 'ana.perez@gmail.com' });
  });

  it('si Facebook no entrega correo, queda sin correo (la pantalla lo pide)', () => {
    expect(readFacebookProfile({ id: '1', name: 'Ana' })).toEqual({ subject: '1', name: 'Ana', email: null });
    expect(readFacebookProfile({ id: '1', name: 'Ana', email: 'no-es-correo' })).toMatchObject({ email: null });
    expect(readFacebookProfile({ id: '1', name: 'Ana', email: 42 })).toMatchObject({ email: null });
  });

  it('sin nombre usa lo de antes de la arroba, o un nombre neutro', () => {
    expect(readFacebookProfile({ id: '1', email: 'ana@x.co' })).toMatchObject({ name: 'ana' });
    expect(readFacebookProfile({ id: '1' })).toMatchObject({ name: 'Mi negocio' });
  });

  it.each([
    ['sin identificador', { name: 'Ana' }],
    ['identificador que no es un número', { id: 'abc', name: 'Ana' }],
    ['identificador numérico en vez de texto', { id: 123, name: 'Ana' }],
    ['identificador gigante', { id: '1'.repeat(40) }],
    ['una lista', [{ id: '1' }]],
    ['nada', null],
  ])('rechaza: %s', (_n, cuerpo) => {
    expect(readFacebookProfile(cuerpo)).toBeNull();
  });

  it('el nombre no pasa de 80 letras', () => {
    expect(readFacebookProfile({ id: '1', name: 'a'.repeat(200) })!.name).toHaveLength(80);
  });
});

describe('Lo que se recuerda de la ida a Facebook (A9)', () => {
  it('lo que se guarda se vuelve a leer igual, y cada ida es distinta', () => {
    const f = newFlow('registro');
    expect(parseFlow(`${f.state}.${f.origen}`)).toEqual(f);
    expect(newFlow('login').state).not.toBe(f.state);
  });

  it.each([undefined, '', 'x', 'a'.repeat(43), `${'a'.repeat(43)}.otro`, `${'a'.repeat(43)}.login.mas`, `corto.login`, `${'a'.repeat(43)}.https://evil.example`])('rechaza una cookie mal hecha: %s', (cookie) => {
    expect(parseFlow(cookie)).toBeNull();
  });
});
