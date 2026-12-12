import { describe, expect, it } from 'vitest';
import { conTelefono } from './auth.service.js';

describe('número de WhatsApp de cada cuenta en la sesión', () => {
  it('suma a cada cuenta el número de su canal conectado', () => {
    const cuentas = conTelefono([{ id: 'a1', name: 'Demo' }], new Map([['a1', { phone: '+57 300 000 0001' }]]));
    expect(cuentas).toEqual([{ id: 'a1', name: 'Demo', phone: '+57 300 000 0001' }]);
  });

  it('sin canal conectado, el número es null', () => {
    expect(conTelefono([{ id: 'a2' }], new Map())[0].phone).toBeNull();
  });
});
