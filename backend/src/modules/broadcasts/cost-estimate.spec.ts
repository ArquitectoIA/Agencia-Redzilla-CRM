import { costFor, currentRates, type Rate } from './cost-estimate.js';

const co = (n: number) => Array.from({ length: n }, () => ({ countryCode: 'CO' }));
const rates: Rate[] = [
  { countryCode: 'CO', category: 'MARKETING', price: 0.0125, currency: 'USD' },
  { countryCode: 'CO', category: 'UTILITY', price: 0.0008, currency: 'USD' },
  { countryCode: 'MX', category: 'MARKETING', price: 0.0305, currency: 'USD' },
];

describe('costo estimado', () => {
  it('D19: 88 destinatarios de Colombia por la tarifa de la categoría', () => {
    expect(costFor(co(88), 'MARKETING', rates)).toEqual({ total: 1.1, currency: 'USD', withoutRate: 0 });
    expect(costFor(co(88), 'UTILITY', rates)).toEqual({ total: 0.0704, currency: 'USD', withoutRate: 0 });
  });

  it('D20: un país sin tarifa no suma y se cuenta aparte', () => {
    const recipients = [...co(3), { countryCode: 'US' }, { countryCode: 'US' }, { countryCode: undefined }];
    expect(costFor(recipients, 'MARKETING', rates)).toEqual({ total: 0.0375, currency: 'USD', withoutRate: 3 });
  });

  it('sin ninguna tarifa aplicable todo queda «sin tarifa»', () => {
    expect(costFor(co(5), 'AUTHENTICATION', rates)).toEqual({ total: 0, currency: 'USD', withoutRate: 5 });
    expect(costFor(co(5), 'MARKETING', [])).toEqual({ total: 0, currency: 'USD', withoutRate: 5 });
    expect(costFor([], 'MARKETING', rates)).toEqual({ total: 0, currency: 'USD', withoutRate: 0 });
  });

  it('suma países distintos sin errores de decimales', () => {
    const recipients = [...co(3), { countryCode: 'MX' }, { countryCode: 'MX' }];
    expect(costFor(recipients, 'MARKETING', rates).total).toBe(0.0985);
    expect(costFor(co(3), 'UTILITY', rates).total).toBe(0.0024);
    expect(costFor(co(5000), 'MARKETING', rates).total).toBe(62.5);
  });

  it('una tarifa en otra moneda no se mezcla: cuenta como sin tarifa', () => {
    const mixed: Rate[] = [...rates, { countryCode: 'BR', category: 'MARKETING', price: 0.3, currency: 'BRL' }];
    expect(costFor([...co(2), { countryCode: 'BR' }], 'MARKETING', mixed)).toEqual({ total: 0.025, currency: 'USD', withoutRate: 1 });
  });

  it('acepta el precio como texto o decimal de la base, y un precio vacío o inválido es «sin tarifa»', () => {
    const as = (price: Rate['price']): Rate[] => [{ countryCode: 'CO', category: 'MARKETING', price, currency: 'USD' }];
    expect(costFor(co(88), 'MARKETING', as('0.0125')).total).toBe(1.1);
    expect(costFor(co(88), 'MARKETING', as({ toString: () => '0.012500' })).total).toBe(1.1);
    expect(costFor(co(5), 'MARKETING', as(''))).toEqual({ total: 0, currency: 'USD', withoutRate: 5 });
    expect(costFor(co(5), 'MARKETING', as('   '))).toEqual({ total: 0, currency: 'USD', withoutRate: 5 });
    expect(costFor(co(5), 'MARKETING', as('abc')).withoutRate).toBe(5);
    expect(costFor(co(5), 'MARKETING', as('0x10')).withoutRate).toBe(5);
    expect(costFor(co(88), 'MARKETING', as(' 0.0125 '))).toEqual({ total: 1.1, currency: 'USD', withoutRate: 0 });
    expect(costFor(co(5), 'MARKETING', as('.5')).withoutRate).toBe(5);
    expect(costFor(co(5), 'MARKETING', as('1e-7')).withoutRate).toBe(5);
    expect(costFor(co(5), 'MARKETING', as(-1)).withoutRate).toBe(5);
  });

  it('el país se compara sin importar mayúsculas', () => {
    expect(costFor([{ countryCode: 'co' }], 'MARKETING', rates).total).toBe(0.0125);
  });
});

describe('tarifas vigentes en una fecha', () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const dated = [
    { countryCode: 'CO', category: 'UTILITY' as const, price: 0.0008, currency: 'USD', effectiveFrom: day('2026-10-01') },
    { countryCode: 'CO', category: 'UTILITY' as const, price: 0.002, currency: 'USD', effectiveFrom: day('2027-01-01') },
    { countryCode: 'CO', category: 'MARKETING' as const, price: 0.0125, currency: 'USD', effectiveFrom: day('2026-10-01') },
  ];
  const utility = (at: string) => currentRates(dated, day(at)).find((r) => r.category === 'UTILITY')?.price;

  it('toma la más reciente que ya rige, por país y categoría', () => {
    expect(utility('2026-12-31')).toBe(0.0008);
    expect(utility('2027-01-01')).toBe(0.002);
    expect(utility('2027-06-01')).toBe(0.002);
    expect(currentRates(dated, day('2027-06-01'))).toHaveLength(2);
  });

  it('antes de la primera fecha no hay tarifa', () => {
    expect(currentRates(dated, day('2026-09-30'))).toEqual([]);
  });

  it('no depende del orden en que llegan', () => {
    expect(currentRates([...dated].reverse(), day('2027-02-01')).find((r) => r.category === 'UTILITY')?.price).toBe(0.002);
  });
});
