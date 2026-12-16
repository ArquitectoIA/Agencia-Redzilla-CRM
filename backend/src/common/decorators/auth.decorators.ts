import { createParamDecorator, ExecutionContext, SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import type { AccountRole } from '../../generated/prisma/client.js';
import { AccountGuard } from '../guards/account.guard.js';

export const IS_PUBLIC = 'redzy:isPublic';
export const ROLES = 'redzy:roles';
export const PLATFORM_ADMIN = 'redzy:platformAdmin';
export const PERMITIDO_BLOQUEADA = 'redzy:permitidoBloqueada';

/** Ruta que una cuenta bloqueada por falta de pago SÍ puede usar: ver su cuenta, pagar y desconectar el WhatsApp (A4). */
export const PermitidoBloqueada = () => SetMetadata(PERMITIDO_BLOQUEADA, true);

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isPlatformAdmin: boolean;
}

/** Ruta abierta, sin sesión. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Ruta solo para el operador de la plataforma. */
export const PlatformAdmin = () => SetMetadata(PLATFORM_ADMIN, true);

/**
 * Ruta dentro de una cuenta (X-Account-Id). Sin roles = cualquier miembro.
 * Con roles = solo esos roles.
 */
export const AccountScoped = (...roles: AccountRole[]) =>
  applyDecorators(SetMetadata(ROLES, roles), UseGuards(AccountGuard));

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
