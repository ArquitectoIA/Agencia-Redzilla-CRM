import { describe, expect, it } from 'vitest';
import { sendState } from './send-state.js';

const ok = { identifiers: [{ type: 'VISIT_ID' as const, value: 'v1' }], accepted: ['VISIT_ID' as const], channelStatus: 'CONNECTED' as const, windowOpen: true };

describe('sendState', () => {
  it('permite enviar cuando todo está en orden', () => {
    expect(sendState(ok)).toEqual({ canSend: true, reason: null });
  });
  it('avisa si la persona no tiene identificador para el canal', () => {
    expect(sendState({ ...ok, identifiers: [{ type: 'PHONE', value: '320' }] }).reason).toBe('NO_RECIPIENT');
  });
  it('ignora identificadores retirados', () => {
    expect(sendState({ ...ok, identifiers: [{ type: 'VISIT_ID', value: 'v1', retiredAt: new Date() }] }).reason).toBe('NO_RECIPIENT');
  });
  it('avisa si la cuenta del canal está desconectada', () => {
    expect(sendState({ ...ok, channelStatus: 'DISCONNECTED' }).reason).toBe('CHANNEL_DISCONNECTED');
    expect(sendState({ ...ok, channelStatus: 'ERROR' }).reason).toBe('CHANNEL_DISCONNECTED');
  });
  it('la ventana cerrada no impide plantillas pero se informa', () => {
    expect(sendState({ ...ok, windowOpen: false })).toEqual({ canSend: true, reason: 'WINDOW_CLOSED' });
  });
  it('sin destinatario manda sobre ventana cerrada', () => {
    expect(sendState({ ...ok, identifiers: [], windowOpen: false })).toEqual({ canSend: false, reason: 'NO_RECIPIENT' });
  });
});
