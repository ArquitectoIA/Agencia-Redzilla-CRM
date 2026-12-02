import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  UnprocessableEntityException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { lastValueFrom, of, throwError, type Observable } from 'rxjs';
import { requestFingerprint } from './idempotency.js';
import type { BeginResult } from './idempotency.service.js';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';

const BODY = { name: 'Ana', phone: '3001112233' };

function setup(begin: BeginResult = { kind: 'proceed', id: 'row-1' }, options: { apiKey?: unknown; headers?: Record<string, unknown> } = {}) {
  const service = {
    begin: vi.fn(async () => begin),
    complete: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
  };
  const interceptor = new IdempotencyInterceptor(service as never);
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 201,
    setHeader: (name: string, value: string | number) => void (headers[name] = String(value)),
    status(code: number) {
      this.statusCode = code;
      return this;
    },
  };
  const req = {
    method: 'POST',
    route: { path: '/api/v1/people' },
    body: BODY,
    headers: { 'idempotency-key': 'clave-0001', ...options.headers },
    apiKey: 'apiKey' in options ? options.apiKey : { id: 'key-1', accountId: 'acc-1', scopes: ['people:write'] },
  };
  const ctx = { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as unknown as ExecutionContext;
  const handler = vi.fn();
  const next = (result: Observable<unknown>): CallHandler => ({
    handle: () => {
      handler();
      return result;
    },
  });
  return { service, interceptor, ctx, res, headers, handler, next };
}

describe('IdempotencyInterceptor', () => {
  it('D8: sin la cabecera responde 400 y no ejecuta nada', async () => {
    const { interceptor, ctx, next, service, handler } = setup(undefined, { headers: { 'idempotency-key': undefined } });
    await expect(interceptor.intercept(ctx, next(of({})))).rejects.toBeInstanceOf(BadRequestException);
    expect(service.begin).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it.each(['corta', 'con espacios aquí', 'a'.repeat(65), 'con/barra/aaaa'])('D8: el formato inválido %s responde 400', async (key) => {
    const { interceptor, ctx, next, service } = setup(undefined, { headers: { 'idempotency-key': key } });
    await expect(interceptor.intercept(ctx, next(of({})))).rejects.toBeInstanceOf(BadRequestException);
    expect(service.begin).not.toHaveBeenCalled();
  });

  it('D8: el mensaje de error explica el formato esperado', async () => {
    const { interceptor, ctx, next } = setup(undefined, { headers: { 'idempotency-key': undefined } });
    await expect(interceptor.intercept(ctx, next(of({})))).rejects.toThrow(/Idempotency-Key/);
  });

  it('sin llave de API autenticada no ejecuta (defensa: el guard debe ir antes)', async () => {
    const { interceptor, ctx, next, service } = setup(undefined, { apiKey: undefined });
    await expect(interceptor.intercept(ctx, next(of({})))).rejects.toBeInstanceOf(UnauthorizedException);
    expect(service.begin).not.toHaveBeenCalled();
  });

  it('pide empezar con la cuenta, la llave de API, la llave de idempotencia y la huella de la petición', async () => {
    const { interceptor, ctx, next, service } = setup();
    await lastValueFrom(await interceptor.intercept(ctx, next(of({ id: 'p1' }))));
    expect(service.begin).toHaveBeenCalledWith('acc-1', 'key-1', 'clave-0001', requestFingerprint('POST', '/v1/people', BODY));
  });

  it('primera vez: ejecuta, guarda estado y cuerpo y devuelve la respuesta', async () => {
    const { interceptor, ctx, next, service, handler, res } = setup();
    res.statusCode = 201;
    const out = await lastValueFrom(await interceptor.intercept(ctx, next(of({ id: 'p1', name: 'Ana' }))));
    expect(out).toEqual({ id: 'p1', name: 'Ana' });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(service.complete).toHaveBeenCalledWith('row-1', 201, { id: 'p1', name: 'Ana' });
    expect(service.abort).not.toHaveBeenCalled();
  });

  it('guarda el estado que dejó el controlador (200 si la persona ya existía)', async () => {
    const { interceptor, ctx, next, service, res } = setup();
    const result = await interceptor.intercept(ctx, next(of({ id: 'p1' })));
    res.statusCode = 200; // lo fija el controlador al ejecutarse
    await lastValueFrom(result);
    expect(service.complete).toHaveBeenCalledWith('row-1', 200, { id: 'p1' });
  });

  it('D9: una repetición devuelve el mismo estado y cuerpo con Idempotent-Replayed, sin ejecutar', async () => {
    const { interceptor, ctx, next, handler, res, headers, service } = setup({ kind: 'replay', status: 201, body: { id: 'p1' } });
    res.statusCode = 200;
    const out = await lastValueFrom(await interceptor.intercept(ctx, next(of({ id: 'otro' }))));
    expect(out).toEqual({ id: 'p1' });
    expect(res.statusCode).toBe(201);
    expect(headers['Idempotent-Replayed']).toBe('true');
    expect(handler).not.toHaveBeenCalled();
    expect(service.complete).not.toHaveBeenCalled();
  });

  it('una respuesta nueva no lleva la cabecera Idempotent-Replayed', async () => {
    const { interceptor, ctx, next, headers } = setup();
    await lastValueFrom(await interceptor.intercept(ctx, next(of({}))));
    expect(headers['Idempotent-Replayed']).toBeUndefined();
  });

  it('D10: la misma llave con otro cuerpo responde 422 y no ejecuta', async () => {
    const { interceptor, ctx, next, handler, service } = setup({ kind: 'mismatch' });
    await expect(interceptor.intercept(ctx, next(of({})))).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(handler).not.toHaveBeenCalled();
    expect(service.complete).not.toHaveBeenCalled();
  });

  it('D11: con otra petición en curso responde 409 con Retry-After y no ejecuta', async () => {
    const { interceptor, ctx, next, handler, headers } = setup({ kind: 'in-progress' });
    await expect(interceptor.intercept(ctx, next(of({})))).rejects.toBeInstanceOf(ConflictException);
    expect(headers['Retry-After']).toBe('1');
    expect(handler).not.toHaveBeenCalled();
  });

  it('D12: si el controlador falla, libera la llave y propaga el mismo error', async () => {
    const { interceptor, ctx, next, service } = setup();
    const boom = new Error('boom');
    await expect(lastValueFrom(await interceptor.intercept(ctx, next(throwError(() => boom))))).rejects.toBe(boom);
    expect(service.abort).toHaveBeenCalledWith('row-1');
    expect(service.complete).not.toHaveBeenCalled();
  });

  it('si no se pudo guardar la respuesta, libera la llave y el error llega al cliente', async () => {
    const { interceptor, ctx, next, service } = setup();
    service.complete.mockRejectedValueOnce(new Error('base caída'));
    await expect(lastValueFrom(await interceptor.intercept(ctx, next(of({ id: 'p1' }))))).rejects.toThrow('base caída');
    expect(service.abort).toHaveBeenCalledWith('row-1');
  });
});
