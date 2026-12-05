import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { ApiCallLogService } from './api-call-log.service.js';
import { ApiKeysController, createApiKeySchema } from './api-keys.controller.js';
import { ApiKeysService } from './api-keys.service.js';

/** Arranca Nest y genera el documento Swagger: con la máquina cargada puede pasar de los 5 s por defecto. */
const LIMITE_MS = 20_000;

describe('ApiKeysController: la API arranca en desarrollo', () => {
  /**
   * En desarrollo, main.ts genera la documentación interna (/api/docs) a partir de los esquemas de zod.
   * Un esquema con fecha (z.coerce.date) hacía que esa generación lanzara «Date cannot be represented
   * in JSON Schema» y la API no arrancaba. Esta prueba reproduce exactamente esa generación.
   */
  it('la documentación interna se genera sin errores con el esquema de creación de llaves', { timeout: LIMITE_MS }, async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ApiKeysController],
      providers: [
        { provide: ApiKeysService, useValue: {} },
        { provide: ApiCallLogService, useValue: {} },
        { provide: PrismaService, useValue: {} },
      ],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    try {
      expect(() => SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Redzy API').build())).not.toThrow();
    } finally {
      await app.close();
    }
  });
});

describe('createApiKeySchema: vencimiento de la llave (B1)', () => {
  const base = { name: 'ERP', scopes: ['people:read'] };
  const future = new Date(Date.now() + 7 * 86_400_000);

  it('sin vencimiento es válido', () => {
    expect(createApiKeySchema.safeParse(base).success).toBe(true);
  });

  it('acepta una fecha y hora ISO futura, con Z o con desfase, y la entrega como Date', () => {
    for (const value of [future.toISOString(), future.toISOString().replace('Z', '-05:00')]) {
      const parsed = createApiKeySchema.safeParse({ ...base, expiresAt: value });
      expect(parsed.success, value).toBe(true);
      expect(parsed.data?.expiresAt).toBeInstanceOf(Date);
    }
  });

  it('acepta solo la fecha (AAAA-MM-DD) si es futura', () => {
    const parsed = createApiKeySchema.safeParse({ ...base, expiresAt: '2999-01-01' });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.expiresAt?.getUTCFullYear()).toBe(2999);
  });

  it.each(['2020-01-01T00:00:00Z', '2020-01-01'])('rechaza una fecha pasada (%s) con un mensaje claro', (value) => {
    const parsed = createApiKeySchema.safeParse({ ...base, expiresAt: value });
    expect(parsed.success).toBe(false);
    expect(JSON.stringify(parsed.error?.issues)).toContain('futuro');
  });

  it.each(['mañana', '31/12/2999', '2999-13-45', '', 1234567890])('rechaza un valor que no es una fecha ISO (%s)', (value) => {
    expect(createApiKeySchema.safeParse({ ...base, expiresAt: value }).success).toBe(false);
  });
});
