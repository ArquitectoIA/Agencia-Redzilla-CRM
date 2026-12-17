import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PAGO_CONFIRMADO, type PagoConfirmadoEvento } from '../billing/billing.constants.js';
import { SoporteService } from '../soporte/soporte.service.js';
import { UsersService } from '../users/users.service.js';
import { soporteGrupoNotice } from './notices.js';
import { PushService } from './push.service.js';

/**
 * A7 · Al confirmarse el PRIMER pago de una cuenta nace su pendiente «Crear grupo de soporte» y el equipo de la plataforma
 * recibe el aviso en el celular. Los administradores de plataforma se buscan por usuario, sin filtrar por cuenta, y el aviso
 * llega a todos sus dispositivos. Un fallo aquí nunca afecta al pago: se registra (sin datos de personas) y se sigue.
 */
@Injectable()
export class SoporteAvisoListener {
  private readonly logger = new Logger(SoporteAvisoListener.name);

  constructor(
    private readonly soporte: SoporteService,
    private readonly users: UsersService,
    private readonly push: PushService,
  ) {}

  @OnEvent(PAGO_CONFIRMADO)
  async onPago(pago: PagoConfirmadoEvento) {
    if (!pago.primerPago) return;
    try {
      const { nuevo, cuenta } = await this.soporte.registrarPrimerPago(pago.accountId);
      if (!nuevo) return;
      const aviso = soporteGrupoNotice(pago.accountId, cuenta);
      for (const userId of await this.users.platformAdminIds()) {
        try {
          await this.push.sendToUserEverywhere(userId, aviso);
        } catch (e) {
          this.logger.error(`Aviso de grupo de soporte no enviado (cuenta ${pago.accountId}): ${(e as Error).name}`);
        }
      }
    } catch (e) {
      this.logger.error(`No se pudo crear el pendiente de soporte de la cuenta ${pago.accountId}: ${(e as Error).name}`);
    }
  }
}
