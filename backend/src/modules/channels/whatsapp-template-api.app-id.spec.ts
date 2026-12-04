import { WhatsAppCloudAdapter } from './adapters/whatsapp-cloud.adapter.js';

const crypto = { decrypt: (s: string) => s.slice(4) };
const channel = { id: 'ch1', accountId: 'acc', type: 'WHATSAPP', externalId: 'PN1', settings: {}, credentials: `enc:${JSON.stringify({ accessToken: 'T', wabaId: '2333' })}` } as never;
const reply = (data: unknown) => Promise.resolve(new Response(JSON.stringify(data), { status: 200 }));

beforeAll(() => {
  // Configuración mínima de prueba: ningún valor es real. La configuración se lee una sola vez, por eso va en su propio archivo.
  vi.stubEnv('DATABASE_URL', 'postgresql://x:x@localhost:5433/x');
  vi.stubEnv('JWT_ACCESS_SECRET', 'a'.repeat(32));
  vi.stubEnv('JWT_REFRESH_SECRET', 'b'.repeat(32));
  vi.stubEnv('ENCRYPTION_KEY', Buffer.alloc(32, 1).toString('base64'));
  vi.stubEnv('META_APP_ID', '5555');
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('con META_APP_ID configurado no le pregunta a Meta por la app', async () => {
  const fetch = vi.fn().mockImplementationOnce(() => reply({ id: 'upload:abc' })).mockImplementationOnce(() => reply({ h: 'H1' }));
  vi.stubGlobal('fetch', fetch);
  const adapter = new WhatsAppCloudAdapter(crypto as never);
  await expect(adapter.uploadTemplateSample(channel, { data: Uint8Array.from([1]), mimeType: 'image/png', fileName: 'a.png' })).resolves.toBe('H1');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(new URL(fetch.mock.calls[0]![0] as string).pathname).toMatch(/\/5555\/uploads$/);
});
