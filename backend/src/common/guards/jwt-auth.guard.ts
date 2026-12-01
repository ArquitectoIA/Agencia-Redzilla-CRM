import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { env } from '../../config/env.js';
import { IS_PUBLIC, PLATFORM_ADMIN, type AuthUser } from '../decorators/auth.decorators.js';

export interface AccessTokenPayload {
  sub: string;
}

/**
 * Guard global: toda ruta exige un access token válido salvo @Public().
 * El usuario se carga en cada petición (un usuario borrado o bloqueado pierde acceso al instante).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Inicia sesión para continuar');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, { secret: env().JWT_ACCESS_SECRET });
    } catch {
      throw new UnauthorizedException('Tu sesión venció');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, isPlatformAdmin: true, lockedUntil: true },
    });
    if (!user) throw new UnauthorizedException('Tu sesión venció');

    const authUser: AuthUser = { id: user.id, email: user.email, name: user.name, isPlatformAdmin: user.isPlatformAdmin };
    req.user = authUser;

    if (this.reflector.getAllAndOverride<boolean>(PLATFORM_ADMIN, targets) && !user.isPlatformAdmin) {
      throw new ForbiddenException('Solo el operador de la plataforma puede hacer esto');
    }
    return true;
  }
}
