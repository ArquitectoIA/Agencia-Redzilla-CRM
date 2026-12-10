import { describe, expect, it, vi } from 'vitest';
import { TenantContext, type TenantScope } from '../../common/context/tenant-context.js';
import { ContactsMediaService, extractLinks } from './contacts-media.service.js';

describe('extractLinks', () => {
  it('saca los enlaces sin la puntuación final ni repetidos', () => {
    expect(extractLinks('Mira https://a.co/x, y también (https://b.co/y?z=1). Otra vez https://a.co/x')).toEqual(['https://a.co/x', 'https://b.co/y?z=1']);
    expect(extractLinks(null)).toEqual([]);
    expect(extractLinks('sin enlaces')).toEqual([]);
  });
});

describe('ContactsMediaService', () => {
  const at = new Date('2026-12-09T10:00:00Z');
  const row = (over: object) => ({ id: 'm1', conversationId: 'c1', direction: 'INBOUND', body: null, createdAt: at, conversation: { channel: { name: 'WhatsApp Ventas' } }, attachment: null, ...over });

  it('junta archivos y enlaces, con su tipo y cuántos hay de cada uno', async () => {
    const findMany = vi.fn(async () => [
      row({ id: 'm1', attachment: { kind: 'AUDIO', mimeType: 'audio/ogg', fileName: null, sizeBytes: 1000, status: 'READY' } }),
      row({ id: 'm2', direction: 'OUTBOUND', body: 'Aquí el catálogo https://x.co/c', attachment: { kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'catalogo.pdf', sizeBytes: 5000, status: 'READY' } }),
    ]);
    const service = new ContactsMediaService({ message: { findMany } } as never);
    const r = await TenantContext.run({ accountId: 'a1', userId: 'u1', role: 'MANAGER' } as TenantScope, () => service.forPerson('p1'));
    expect(r.counts).toEqual({ image: 0, video: 0, audio: 1, document: 1, link: 1 });
    expect(r.items.map((i) => [i.kind, i.direction])).toEqual([['audio', 'IN'], ['document', 'OUT'], ['link', 'OUT']]);
    expect(r.items[2].url).toBe('https://x.co/c');
    expect(findMany.mock.calls[0][0].where).toMatchObject({ accountId: 'a1', conversation: { personId: 'p1' } });
    expect(r.truncated).toBe(false);
  });
});
