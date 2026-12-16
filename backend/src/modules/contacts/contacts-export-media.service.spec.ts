import { describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../common/context/tenant-context.js';
import { ContactsExportMediaService, extensionDe, hasMedia, nombreSeguro } from './contacts-export-media.service.js';

const dueno = { accountId: 'acc-1', userId: 'u1', role: 'OWNER' } as never;
const en = (fecha: string) => new Date(fecha);

function servicio(messages: unknown[], getMedia = vi.fn(async () => ({ data: new Uint8Array([1, 2, 3]), mimeType: 'image/jpeg' }))) {
  const prisma = { message: { findMany: vi.fn(async () => messages) } };
  return { svc: new ContactsExportMediaService(prisma as never, { getMedia } as never), getMedia };
}

const base = { conversationId: 'c1', conversation: { channel: { name: 'WhatsApp Ventas' } } };
const mensajes = [
  { ...base, id: 'm1', direction: 'INBOUND', senderType: 'CONTACT', type: 'TEXT', body: 'Hola', createdAt: en('2026-12-10T15:00:00Z'), attachment: null },
  { ...base, id: 'm2', direction: 'INBOUND', senderType: 'CONTACT', type: 'IMAGE', body: null, createdAt: en('2026-12-10T15:05:00Z'), attachment: { kind: 'IMAGE', mimeType: 'image/jpeg', fileName: null, status: 'READY' } },
  { ...base, id: 'm3', direction: 'OUTBOUND', senderType: 'AI', type: 'TEXT', body: 'Claro', createdAt: en('2026-12-10T15:06:00Z'), attachment: null },
  { ...base, id: 'm4', direction: 'INBOUND', senderType: 'CONTACT', type: 'DOCUMENT', body: null, createdAt: en('2026-12-10T15:07:00Z'), attachment: { kind: 'DOCUMENT', mimeType: 'application/pdf', fileName: 'Cotización.pdf', status: 'READY' } },
];

describe('exportar medios', () => {
  it('nombres y extensiones seguros', () => {
    expect(nombreSeguro('Ana/../Pérez: "VIP"?', 'x')).toBe('Ana .. Pérez VIP');
    expect(nombreSeguro('   ', 'Sin nombre')).toBe('Sin nombre');
    expect(extensionDe('Cotización.PDF', null)).toBe('pdf');
    expect(extensionDe(null, 'audio/ogg; codecs=opus')).toBe('ogg');
    expect(extensionDe(null, 'algo/raro')).toBe('bin');
    expect(hasMedia({})).toBe(false);
    expect(hasMedia({ audios: true })).toBe(true);
  });

  it('solo mensajes: una carpeta por contacto con mensajes.txt y sin pedir archivos', async () => {
    const { svc, getMedia } = servicio(mensajes);
    const partes = await TenantContext.run(dueno, () => svc.armar([{ id: 'p1', name: 'Ana Pérez', phone: '+57 300 111 2233' }], { messages: true }));
    expect(partes.map((p) => p.name)).toEqual(['Ana Pérez-573001112233/mensajes.txt']);
    const texto = partes[0].data.toString('utf8');
    expect(texto).toContain('Ana Pérez (WhatsApp Ventas): Hola');
    expect(texto).toContain('Redzy (WhatsApp Ventas): Claro');
    expect(texto).toContain('[Imagen]');
    expect(texto).toContain('[Documento: Cotización.pdf]');
    expect(getMedia).not.toHaveBeenCalled();
  });

  it('cuenta lo que va pasando: cada contacto con su número y cada archivo que entra al zip', async () => {
    const { svc } = servicio(mensajes);
    const avance = { chat: vi.fn(), archivo: vi.fn() };
    await TenantContext.run(dueno, () =>
      svc.armar([{ id: 'p1', name: 'Ana', phone: '300' }, { id: 'p2', name: null, phone: '' }], { images: true, documents: true }, undefined, avance),
    );
    expect(avance.chat).toHaveBeenNthCalledWith(1, 'Ana', 4, 1);
    expect(avance.chat).toHaveBeenNthCalledWith(2, 'Sin nombre', 4, 2);
    expect(avance.archivo).toHaveBeenCalledWith(expect.stringMatching(/\.pdf$/), 'Ana-300/documentos');
    expect(avance.archivo).toHaveBeenCalledTimes(4); // 2 archivos por contacto
  });

  it('descarga solo los tipos elegidos y los guarda por carpeta', async () => {
    const { svc, getMedia } = servicio(mensajes);
    const partes = await TenantContext.run(dueno, () => svc.armar([{ id: 'p1', name: 'Ana', phone: '300' }], { images: true, documents: true }));
    expect(getMedia).toHaveBeenCalledTimes(2);
    expect(getMedia).toHaveBeenCalledWith('c1', 'm2', true);
    const nombres = partes.map((p) => p.name);
    expect(nombres.some((n) => /^Ana-300\/imagenes\/.+_001_imagen\.jpg$/.test(n))).toBe(true);
    expect(nombres.some((n) => /^Ana-300\/documentos\/.+_002_Cotización\.pdf$/.test(n))).toBe(true);
    expect(nombres.some((n) => n.endsWith('mensajes.txt'))).toBe(false);
  });

  it('un archivo que no se puede bajar no rompe la exportación y queda anotado en LEEME.txt', async () => {
    const getMedia = vi.fn().mockRejectedValueOnce(new Error('ya no está')).mockResolvedValueOnce({ data: new Uint8Array([9]), mimeType: 'application/pdf' });
    const { svc } = servicio(mensajes, getMedia);
    const partes = await TenantContext.run(dueno, () => svc.armar([{ id: 'p1', name: 'Ana', phone: '300' }], { images: true, documents: true }));
    expect(partes.some((p) => p.name.includes('/documentos/'))).toBe(true);
    expect(partes.find((p) => p.name === 'LEEME.txt')?.data.toString()).toContain('1 archivo(s) no se pudieron descargar');
  });

  it('exporta los enlaces de los mensajes en enlaces.txt, sin repetir', async () => {
    const conEnlaces = [
      { ...base, id: 'e1', direction: 'INBOUND', senderType: 'CONTACT', type: 'TEXT', body: 'mira https://ejemplo.com/a.', createdAt: en('2026-12-10T15:00:00Z'), attachment: null },
      { ...base, id: 'e2', direction: 'OUTBOUND', senderType: 'USER', type: 'TEXT', body: 'y también https://ejemplo.com/a', createdAt: en('2026-12-10T15:01:00Z'), attachment: null },
    ];
    const { svc, getMedia } = servicio(conEnlaces);
    const partes = await TenantContext.run(dueno, () => svc.armar([{ id: 'p1', name: 'Ana', phone: '300' }], { links: true }));
    expect(partes.map((p) => p.name)).toEqual(['Ana-300/enlaces.txt']);
    const lineas = partes[0].data.toString('utf8').trim().split('\n');
    expect(lineas).toHaveLength(2);
    expect(lineas[0]).toContain('Ana: https://ejemplo.com/a');
    expect(getMedia).not.toHaveBeenCalled();
  });

  it('dos contactos con el mismo nombre y teléfono no pisan su carpeta; los que no tienen mensajes no crean carpeta', async () => {
    const prisma = { message: { findMany: vi.fn().mockResolvedValueOnce(mensajes.slice(0, 1)).mockResolvedValueOnce(mensajes.slice(0, 1)).mockResolvedValueOnce([]) } };
    const svc = new ContactsExportMediaService(prisma as never, { getMedia: vi.fn() } as never);
    const partes = await TenantContext.run(dueno, () =>
      svc.armar([{ id: 'p1', name: 'Ana', phone: '300' }, { id: 'p2', name: 'Ana', phone: '300' }, { id: 'p3', name: 'Sin chat', phone: '' }], { messages: true }),
    );
    expect(partes).toHaveLength(2);
    expect(new Set(partes.map((p) => p.name)).size).toBe(2);
  });

  it('con la hoja de datos agrega index.html primero: datos del contacto, mensajes y el archivo enlazado', async () => {
    const { svc } = servicio(mensajes);
    const partes = await TenantContext.run(dueno, () => svc.armar([{ id: 'p1', name: 'Ana', phone: '300' }], { messages: true, images: true }, { headers: ['Nombre', 'Correo'], rows: [['Ana', 'ana@correo.co']] }));
    expect(partes[0]!.name).toBe('index.html');
    const html = partes[0]!.data.toString('utf8');
    expect(html).toContain('ana@correo.co');
    expect(html).toContain('Ana-300/imagenes/');
    expect(html).toContain('Hola');
    expect(partes.some((p) => p.name === 'Ana-300/mensajes.txt')).toBe(true);
  });

  it('el visor lista también a los contactos sin mensajes', async () => {
    const prisma = { message: { findMany: vi.fn(async () => []) } };
    const svc = new ContactsExportMediaService(prisma as never, { getMedia: vi.fn() } as never);
    const partes = await TenantContext.run(dueno, () => svc.armar([{ id: 'p3', name: 'Sin chat', phone: '' }], { messages: true }, { headers: ['Nombre'], rows: [['Sin chat']] }));
    expect(partes).toHaveLength(1);
    expect(partes[0]!.data.toString('utf8')).toContain('Sin chat');
  });
});
