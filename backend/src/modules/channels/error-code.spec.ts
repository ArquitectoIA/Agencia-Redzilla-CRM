import { describe, expect, it } from 'vitest';
import { codigoDeError } from './channel-adapter.js';

/** `Message.errorCode` es un entero de 32 bits: cualquier otra cosa es «sin código». */
describe('codigoDeError', () => {
  it.each([131026, 0, -1, 2 ** 31 - 1, -(2 ** 31 - 1)])('acepta el entero %s', (c) => expect(codigoDeError(c)).toBe(c));
  it.each([2 ** 31, -(2 ** 31), 3_000_000_000, 1.5, Number.NaN, Infinity, '131026', null, undefined, {}, true])('descarta %s', (c) => expect(codigoDeError(c)).toBeUndefined());
});
