import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { env } from '../../config/env.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { BoldClient } from './bold.client.js';
import type { BoldEvent } from './bold-event.js';
import {
  MESES_POR_PAGO,
  PAGO_CONFIRMADO,
  PAGO_FALLIDO,
  RECEIPT_SENDER,
  type PagoConfirmadoEvento,
  type PagoFallidoEvento,
  type ReceiptSender,
} from './billing.constants.js';

const PUBLICO = { id: true, status: true, amountCop: true, months: true, periodStart: true, periodEnd: true, paidAt: true, createdAt: true, failureReason: true } as const;

/** Cobro de la suscripción con Bold (A3). Este módulo es el dueño de los pagos; la cuenta solo se toca por TenancyService. */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenancy: TenancyService,
    private readonly bold: BoldClient,
    private readonly events: EventEmitter2,
    @Optional() @Inject(RECEIPT_SENDER) private readonly receipts?: ReceiptSender,
  ) {}

  /** Precio (el de su plan, null si está por definir) y últimos pagos de la cuenta: el comprobante que ve la persona. */
  async resumen(accountId: string, precioMensualCop: number | null) {
    const pagos = await this.prisma.subscriptionPayment.findMany({ where: { accountId, status: { not: 'PENDING' } }, orderBy: { createdAt: 'desc' }, take: 24, select: PUBLICO });
    return { precioMensualCop, meses: MESES_POR_PAGO, pagos };
  }

  /**
   * A6 · Todos los pagos de suscripción de una cuenta, para el equipo de Redzy (los pendientes y fallidos también: ahí se ve
   * un pago que no llegó o que Bold avisó con otro valor). Solo lo lee la ruta del operador. Sin el enlace de pago.
   */
  async historialDePagos(accountId: string) {
    if (!(await this.tenancy.existe(accountId))) throw new NotFoundException('No encontramos esa empresa');
    const items = await this.prisma.subscriptionPayment.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { ...PUBLICO, reference: true, boldPaymentId: true },
    });
    return { items };
  }

  /** Un solo comprobante de la cuenta; otra cuenta no lo ve. */
  comprobante(accountId: string, id: string) {
    return this.prisma.subscriptionPayment.findFirst({ where: { id, accountId }, select: PUBLICO });
  }

  /** «Pagar»: deja un pago pendiente por el precio del plan de la cuenta (A6) y devuelve la dirección del pago de Bold. */
  async iniciarPago(accountId: string, nombreCuenta: string, precioCop: number) {
    const reference = `rz-${accountId}-${randomBytes(6).toString('hex')}`;
    const pago = await this.prisma.subscriptionPayment.create({ data: { accountId, reference, amountCop: precioCop, months: MESES_POR_PAGO }, select: { id: true } });
    try {
      const url = await this.bold.crearLink({
        reference,
        amountCop: precioCop,
        description: `Suscripción mensual Redzy · ${nombreCuenta}`.slice(0, 100),
        callbackUrl: `${env().APP_URL}/suscripcion?pago=${pago.id}`,
      });
      await this.prisma.subscriptionPayment.update({ where: { id: pago.id }, data: { checkoutUrl: url } });
      return { id: pago.id, url };
    } catch (e) {
      await this.prisma.subscriptionPayment.delete({ where: { id: pago.id } }).catch(() => undefined);
      throw e;
    }
  }

  /**
   * Aviso de Bold con la firma ya verificada. Es el ÚNICO camino que activa una cuenta; la vuelta del navegador nunca lo hace.
   * Idempotente: el pago solo pasa de pendiente a aprobado una vez, y el identificador del aviso es único.
   */
  async procesarAviso(evento: BoldEvent): Promise<void> {
    const aprobado = evento.type === 'SALE_APPROVED';
    if (!aprobado && evento.type !== 'SALE_REJECTED') return;
    const reference = evento.data?.metadata?.reference;
    if (!reference) {
      this.logger.warn(`Aviso de Bold ${evento.id} sin referencia: se ignora`);
      return;
    }
    const pago = await this.prisma.subscriptionPayment.findUnique({ where: { reference } });
    if (!pago) {
      this.logger.warn(`Aviso de Bold ${evento.id} con una referencia que no es de ninguna cuenta: se ignora`);
      return;
    }
    return aprobado ? this.confirmar(pago, evento) : this.rechazar(pago, evento);
  }

  private async confirmar(pago: { id: string; accountId: string; amountCop: number; months: number }, evento: BoldEvent) {
    if (evento.data?.amount?.total !== pago.amountCop) {
      // Plata recibida por otro valor: no se activa sola; queda a la vista para revisarla.
      this.logger.warn(`Pago ${pago.id}: Bold avisa ${evento.data?.amount?.total ?? '?'} y se esperaban ${pago.amountCop}; no se activa`);
      await this.prisma.subscriptionPayment.update({ where: { id: pago.id }, data: { status: 'MISMATCH', boldEventId: null, boldPaymentId: evento.data?.payment_id, failureReason: 'El valor pagado no coincide' } });
      return;
    }
    const antes = await this.prisma.subscriptionPayment.count({ where: { accountId: pago.accountId, status: 'APPROVED' } });
    let reclamado: { count: number };
    try {
      reclamado = await this.prisma.subscriptionPayment.updateMany({
        where: { id: pago.id, status: { in: ['PENDING', 'REJECTED'] } },
        data: { status: 'APPROVED', boldEventId: evento.id, boldPaymentId: evento.data?.payment_id, paidAt: new Date(), failureReason: null },
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return; // ese aviso ya se usó en otro pago
      throw e;
    }
    if (reclamado.count === 0) return; // aviso repetido: ya estaba aprobado

    let periodo: Awaited<ReturnType<TenancyService['extendSubscription']>>;
    try {
      periodo = await this.tenancy.extendSubscription(pago.accountId, pago.months);
    } catch (e) {
      // No quedó activa: el pago vuelve a pendiente y el error sube para que Bold reenvíe el aviso.
      await this.prisma.subscriptionPayment.update({ where: { id: pago.id }, data: { status: 'PENDING', boldEventId: null, paidAt: null } });
      throw e;
    }
    await this.prisma.subscriptionPayment.update({ where: { id: pago.id }, data: { periodStart: periodo.desde, periodEnd: periodo.hasta } });

    const info: PagoConfirmadoEvento = { accountId: pago.accountId, paymentId: pago.id, amountCop: pago.amountCop, months: pago.months, periodEnd: periodo.hasta, primerPago: antes === 0 };
    this.events.emit(PAGO_CONFIRMADO, info);
    await this.enviarRecibo(info);
  }

  private async rechazar(pago: { id: string; accountId: string }, evento: BoldEvent) {
    const reason = 'Bold no pudo cobrar el pago';
    const r = await this.prisma.subscriptionPayment.updateMany({
      where: { id: pago.id, status: 'PENDING' },
      data: { status: 'REJECTED', boldEventId: evento.id, boldPaymentId: evento.data?.payment_id, failureReason: reason },
    }).catch((e: { code?: string }) => (e.code === 'P2002' ? { count: 0 } : Promise.reject(e)));
    if (r.count === 0) return;
    const info: PagoFallidoEvento = { accountId: pago.accountId, paymentId: pago.id, reason };
    this.events.emit(PAGO_FALLIDO, info);
  }

  /** El recibo no puede romper la confirmación: si falla, el pago sigue confirmado y el comprobante está en la app. */
  private async enviarRecibo(info: PagoConfirmadoEvento) {
    if (!this.receipts) return;
    try {
      await this.receipts.sendReceipt({ accountId: info.accountId, paymentId: info.paymentId, amountCop: info.amountCop, periodEnd: info.periodEnd });
      await this.prisma.subscriptionPayment.update({ where: { id: info.paymentId }, data: { receiptSentAt: new Date() } });
    } catch (e) {
      this.logger.warn(`No se pudo enviar el recibo del pago ${info.paymentId}: ${(e as Error).message}`);
    }
  }
}
