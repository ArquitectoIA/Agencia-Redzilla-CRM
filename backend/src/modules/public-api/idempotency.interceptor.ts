import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { catchError, from, mergeMap, of, throwError, type Observable } from 'rxjs';
import { routePattern } from './api-call-log.service.js';
import type { ApiKeyPrincipal } from './api-key.guard.js';
import { IDEMPOTENCY_KEY_FORMAT, requestFingerprint } from './idempotency.js';
import { IdempotencyService } from './idempotency.service.js';

/**
 * Hace idempotentes las escrituras de /v1. Exige la cabecera `Idempotency-Key`; repetir la misma petición
 * devuelve la misma respuesta sin ejecutar nada. Va después del guard de la llave de API (que fija `req.apiKey`)
 * y antes de la validación del cuerpo, así que una petición inválida libera la llave y se puede corregir.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly idempotency: IdempotencyService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const principal: ApiKeyPrincipal | undefined = req.apiKey;
    if (!principal) throw new UnauthorizedException('Llave de API inválida');

    const key: unknown = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !IDEMPOTENCY_KEY_FORMAT.test(key)) {
      throw new BadRequestException(
        'Falta la cabecera Idempotency-Key o no es válida. Envía una cadena única por operación, de 8 a 64 caracteres entre letras, números, -, _, . y :',
      );
    }

    const hash = requestFingerprint(req.method, routePattern(req), req.body);
    const begin = await this.idempotency.begin(principal.accountId, principal.id, key, hash);

    switch (begin.kind) {
      case 'replay':
        res.status(begin.status);
        res.setHeader('Idempotent-Replayed', 'true');
        return of(begin.body);
      case 'mismatch':
        throw new UnprocessableEntityException('Esa Idempotency-Key ya se usó con una petición distinta. Usa una llave nueva para una operación nueva.');
      case 'in-progress':
        res.setHeader('Retry-After', '1');
        throw new ConflictException('Hay otra petición con esa Idempotency-Key en curso. Reintenta en un momento.');
      case 'proceed':
        break;
    }

    const id = begin.id;
    return next.handle().pipe(
      mergeMap(async (body: unknown) => {
        await this.idempotency.complete(id, res.statusCode, body);
        return body;
      }),
      // Cualquier fallo libera la llave para que el integrador pueda reintentar con la misma.
      catchError((error: unknown) => from(this.idempotency.abort(id)).pipe(mergeMap(() => throwError(() => error)))),
    );
  }
}
