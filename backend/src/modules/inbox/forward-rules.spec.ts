import { describe, expect, it } from 'vitest';
import { clientIdDeReenvio, esReenviable, esSticker, reenvioSchema } from './forward-rules.js';

const base = { status: 'SENT', body: null, attachment: null };
const archivo = { providerMediaId: 'wa-1', storageRef: null };

describe('Qué mensajes se pueden reenviar', () => {
  it('texto con contenido, sí; texto vacío, no', () => {
    expect(esReenviable({ ...base, type: 'TEXT', body: 'Hola' })).toBe(true);
    expect(esReenviable({ ...base, type: 'TEXT', body: '   ' })).toBe(false);
    expect(esReenviable({ ...base, type: 'TEXT', body: null })).toBe(false);
  });

  it('imagen, video, audio y documento con su archivo, sí; sin archivo, no', () => {
    for (const type of ['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT']) {
      expect(esReenviable({ ...base, type, attachment: archivo })).toBe(true);
      expect(esReenviable({ ...base, type, attachment: { providerMediaId: null, storageRef: 'acc/x' } })).toBe(true);
      expect(esReenviable({ ...base, type, attachment: { providerMediaId: null, storageRef: null } })).toBe(false);
      expect(esReenviable({ ...base, type })).toBe(false);
    }
  });

  it('notas internas, plantillas, ubicación, botones y tipos no soportados, no', () => {
    for (const type of ['NOTE', 'TEMPLATE', 'LOCATION', 'INTERACTIVE', 'UNSUPPORTED']) {
      expect(esReenviable({ ...base, type, body: 'texto', attachment: archivo })).toBe(false);
    }
  });

  it('un mensaje que falló o que sigue sin enviarse, no', () => {
    expect(esReenviable({ ...base, type: 'TEXT', body: 'Hola', status: 'FAILED' })).toBe(false);
    expect(esReenviable({ ...base, type: 'TEXT', body: 'Hola', status: 'PENDING' })).toBe(false);
  });

  it('un sticker es una imagen marcada como sticker', () => {
    expect(esSticker({ type: 'IMAGE', payload: { kind: 'sticker' } })).toBe(true);
    expect(esSticker({ type: 'IMAGE', payload: null })).toBe(false);
    expect(esSticker({ type: 'VIDEO', payload: { kind: 'sticker' } })).toBe(false);
  });

  it('el reenvío pide mensajes, chats e identificador, dentro de los topes', () => {
    const ok = { messageIds: ['m1'], destinationIds: ['c2'], clientId: 'cli-12345' };
    expect(reenvioSchema.safeParse(ok).success).toBe(true);
    expect(reenvioSchema.safeParse({ ...ok, messageIds: [] }).success).toBe(false);
    expect(reenvioSchema.safeParse({ ...ok, destinationIds: [] }).success).toBe(false);
    expect(reenvioSchema.safeParse({ ...ok, messageIds: Array.from({ length: 21 }, (_, i) => `m${i}`) }).success).toBe(false);
    expect(reenvioSchema.safeParse({ ...ok, destinationIds: ['a', 'b', 'c', 'd', 'e', 'f'] }).success).toBe(false);
    expect(reenvioSchema.safeParse({ ...ok, clientId: 'corto' }).success).toBe(false);
    expect(reenvioSchema.safeParse({ messageIds: ['m1'], destinationIds: ['c2'] }).success).toBe(false);
  });

  it('el identificador de cada copia depende del reenvío y del mensaje', () => {
    expect(clientIdDeReenvio('cli-1', 'm1')).toBe('cli-1:m1');
    expect(clientIdDeReenvio('cli-1', 'm1')).not.toBe(clientIdDeReenvio('cli-1', 'm2'));
    expect(clientIdDeReenvio('cli-1', 'm1')).not.toBe(clientIdDeReenvio('cli-2', 'm1'));
  });
});
