import { Controller, Get, Req } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { applyTrustProxy } from './trust-proxy.js';

@Controller()
class IpController {
  @Get('ip')
  ip(@Req() req: { ip: string }) {
    return { ip: req.ip };
  }
}

/** Las pruebas que arrancan aplicaciones Nest de verdad pueden pasar de los 5 s por defecto con la máquina cargada. */
const LIMITE_MS = 20_000;

async function appFor(nodeEnv: string) {
  const moduleRef = await Test.createTestingModule({ controllers: [IpController] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  applyTrustProxy(app, nodeEnv);
  await app.init();
  return app;
}

describe('applyTrustProxy', () => {
  it('en producción confía en un único salto', () => {
    const app = { set: vi.fn() };
    applyTrustProxy(app, 'production');
    expect(app.set).toHaveBeenCalledExactlyOnceWith('trust proxy', 1);
  });

  it.each(['development', 'test'])('en %s no confía en ningún proxy', (env) => {
    const app = { set: vi.fn() };
    applyTrustProxy(app, env);
    expect(app.set).not.toHaveBeenCalled();
  });

  it('en producción req.ip es la IP de X-Forwarded-For; fuera de producción es la del socket', { timeout: LIMITE_MS }, async () => {
    const prod = await appFor('production');
    const dev = await appFor('development');
    try {
      const a = await request(prod.getHttpServer()).get('/ip').set('X-Forwarded-For', '203.0.113.7');
      expect(a.body.ip).toBe('203.0.113.7');
      const b = await request(dev.getHttpServer()).get('/ip').set('X-Forwarded-For', '203.0.113.7');
      expect(b.body.ip).not.toBe('203.0.113.7');
    } finally {
      await prod.close();
      await dev.close();
    }
  });

  it('con un solo salto confiable ignora direcciones extra falsificadas al inicio de la cadena', { timeout: LIMITE_MS }, async () => {
    const app = await appFor('production');
    try {
      // El proxy añade la IP real al final; lo que el cliente puso antes no se toma.
      const res = await request(app.getHttpServer()).get('/ip').set('X-Forwarded-For', '1.2.3.4, 203.0.113.7');
      expect(res.body.ip).toBe('203.0.113.7');
    } finally {
      await app.close();
    }
  });
});
