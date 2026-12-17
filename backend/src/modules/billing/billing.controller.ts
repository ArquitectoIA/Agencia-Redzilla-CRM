import { ConflictException, Controller, Get, HttpCode, Logger, NotFoundException, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AccountScoped, PermitidoBloqueada, PlatformAdmin, Public } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { env } from '../../config/env.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { PlanCatalogService } from '../plan-limits/plan-catalog.service.js';
import { PlanLimitsService } from '../plan-limits/plan-limits.service.js';
import { BillingService } from './billing.service.js';
import { verifyBoldSignature } from './bold-signature.js';
import { boldEventSchema } from './bold-event.js';

/** A6 · Panel central: los pagos de Bold de cada empresa. Solo el equipo de la plataforma. */
@PlatformAdmin()
@Controller('admin/accounts')
export class BillingAdminController {
  constructor(private readonly billing: BillingService) {}

  @Get(':id/pagos')
  pagos(@Param('id') id: string) {
    return this.billing.historialDePagos(id);
  }
}

/** Suscripción de la cuenta activa: precio, comprobantes y «Pagar». */
@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly tenancy: TenancyService,
    private readonly limits: PlanLimitsService,
    private readonly catalogo: PlanCatalogService,
  ) {}

  /** A5 · Uso de cada límite del plan (números, personas, contactos activos) de la cuenta activa, para las barras de «Suscripción». */
  @AccountScoped()
  @PermitidoBloqueada()
  @Get('limits')
  limites() {
    return this.limits.uso(TenantContext.current().accountId);
  }

  @AccountScoped()
  @PermitidoBloqueada()
  @Get('subscription')
  async resumen() {
    const cuenta = await this.tenancy.getCurrentAccount();
    return this.billing.resumen(cuenta.id, await this.catalogo.precioMensual(cuenta.plan));
  }

  @AccountScoped()
  @PermitidoBloqueada()
  @Get('payments/:id')
  async comprobante(@Param('id') id: string) {
    const pago = await this.billing.comprobante(TenantContext.current().accountId, id);
    if (!pago) throw new NotFoundException('No encontramos ese pago');
    return pago;
  }

  @AccountScoped('OWNER', 'ADMIN')
  @PermitidoBloqueada()
  @Post('checkout')
  async pagar() {
    const cuenta = await this.tenancy.getCurrentAccount();
    const precio = await this.catalogo.precioMensual(cuenta.plan);
    // Un plan sin precio no se cobra: es mejor avisar que cobrar un valor inventado.
    if (precio === null) throw new ConflictException('El precio de tu plan todavía no está definido. Escribe a asistencia desde Ayuda y lo resolvemos.');
    return this.billing.iniciarPago(cuenta.id, cuenta.name, precio);
  }
}

/** Aviso firmado de Bold. Pública y sin límite de peticiones, como la de Meta: la firma es la única puerta. */
@Public()
@SkipThrottle()
@Controller('webhooks')
export class BoldWebhookController {
  private readonly logger = new Logger(BoldWebhookController.name);

  constructor(private readonly billing: BillingService) {}

  @Post('bold')
  @HttpCode(200)
  async recibir(@Req() req: RawBodyRequest<Request>) {
    const firma = req.headers['x-bold-signature'];
    const rawBody = req.rawBody ?? Buffer.alloc(0);
    const result = verifyBoldSignature({
      rawBody,
      header: typeof firma === 'string' ? firma : undefined,
      secret: env().BOLD_SECRET_KEY,
      sandbox: env().BOLD_SANDBOX,
      nodeEnv: env().NODE_ENV,
    });
    if (!result.ok) {
      this.logger.warn(`Aviso de Bold rechazado: firma inválida (${result.reason})`);
      throw new UnauthorizedException('Firma inválida');
    }
    // Se lee el cuerpo sin modificar, ya verificado; uno que no sea un aviso de Bold se ignora sin error.
    let json: unknown;
    try {
      json = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return { ok: true };
    }
    const evento = boldEventSchema.safeParse(json);
    if (!evento.success) return { ok: true };
    await this.billing.procesarAviso(evento.data);
    return { ok: true };
  }
}
