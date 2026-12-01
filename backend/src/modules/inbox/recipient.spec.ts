import { pickRecipient } from './recipient.js';

const phone = (value: string, retiredAt: Date | null = null, createdAt?: Date) => ({ type: 'PHONE' as const, value, retiredAt, createdAt });
const bsuid = (value: string, retiredAt: Date | null = null) => ({ type: 'BSUID' as const, value, retiredAt });

describe('pickRecipient: a quién se le escribe (A6, A7)', () => {
  it('elige el identificador vigente según el orden de tipos del canal', () => {
    const picked = pickRecipient([bsuid('US.1'), phone('573001112233')], ['PHONE', 'BSUID']);
    expect(picked?.value).toBe('573001112233');
  });

  it('ignora un teléfono retirado y usa el vigente', () => {
    const picked = pickRecipient([phone('573001112233', new Date()), phone('573009998877')], ['PHONE', 'BSUID']);
    expect(picked?.value).toBe('573009998877');
  });

  it('si el teléfono está retirado y hay BSUID vigente, escribe al BSUID', () => {
    const picked = pickRecipient([phone('573001112233', new Date()), bsuid('US.2')], ['PHONE', 'BSUID']);
    expect(picked).toMatchObject({ type: 'BSUID', value: 'US.2' });
  });

  it('nunca devuelve un identificador retirado aunque sea el único', () => {
    expect(pickRecipient([phone('573001112233', new Date()), bsuid('US.1', new Date())], ['PHONE', 'BSUID'])).toBeUndefined();
  });

  it('sin identificadores de los tipos del canal devuelve nada', () => {
    expect(pickRecipient([{ type: 'EMAIL' as const, value: 'a@b.co' }], ['PHONE', 'BSUID'])).toBeUndefined();
  });

  it('con dos teléfonos vigentes elige el más reciente, sin importar el orden de la lista', () => {
    const old = phone('573001112233', null, new Date('2026-01-01'));
    const recent = phone('573009998877', null, new Date('2026-06-01'));
    expect(pickRecipient([recent, old], ['PHONE'])?.value).toBe('573009998877');
    expect(pickRecipient([old, recent], ['PHONE'])?.value).toBe('573009998877');
  });
});
