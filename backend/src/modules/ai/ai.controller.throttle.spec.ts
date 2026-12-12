import 'reflect-metadata';
import { AiController } from './ai.controller.js';

describe('AiController — límites', () => {
  it('probar un proveedor tiene un tope fijo de 5 por minuto', () => {
    const handler = AiController.prototype.testProvider;
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(5);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(60_000);
  });
});
