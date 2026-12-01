import { computeCostUsd } from './cost.js';

describe('computeCostUsd', () => {
  const price = { inputPerMTok: 4, outputPerMTok: 20, cachedPerMTok: 0.2 };

  it('cobra entrada, salida y caché a su tarifa', () => {
    // 1.000.000 entrada ($4) + 100.000 salida ($2) + 500.000 en caché ($0.10)
    expect(computeCostUsd({ inputTokens: 1_000_000, outputTokens: 100_000, cachedTokens: 500_000 }, price)).toBeCloseTo(6.1, 6);
  });

  it('sin precio registrado cuesta 0 (y se ve en el informe como modelo sin precio)', () => {
    expect(computeCostUsd({ inputTokens: 1000, outputTokens: 1000, cachedTokens: 0 }, null)).toBe(0);
  });

  it('redondea a 6 decimales', () => {
    expect(computeCostUsd({ inputTokens: 1, outputTokens: 1, cachedTokens: 1 }, price)).toBe(0.000024);
  });
});
