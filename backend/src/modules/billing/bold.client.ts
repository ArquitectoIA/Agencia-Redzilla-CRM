import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { env } from '../../config/env.js';

export interface CrearLinkInput {
  reference: string;
  amountCop: number;
  description: string;
  /** Adónde vuelve la persona al terminar. Solo muestra «Pago recibido»: nunca activa la cuenta. */
  callbackUrl: string;
}

/** Llamadas a Bold. Se separa para poder probar el cobro sin salir a internet. */
@Injectable()
export class BoldClient {
  /** Crea el link de pago de Bold y devuelve su dirección. */
  async crearLink(input: CrearLinkInput): Promise<string> {
    const key = env().BOLD_IDENTITY_KEY;
    if (!key) throw new ServiceUnavailableException('El pago en línea todavía no está disponible. Inténtalo más tarde.');
    const res = await fetch('https://integrations.api.bold.co/online/link/v1', {
      method: 'POST',
      headers: { Authorization: `x-api-key ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount_type: 'CLOSE',
        amount: { currency: 'COP', total_amount: input.amountCop },
        reference: input.reference,
        description: input.description,
        callback_url: input.callbackUrl,
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { payload?: { url?: string } } | null;
    const url = body?.payload?.url;
    if (!res?.ok || !url) throw new ServiceUnavailableException('No pudimos abrir el pago. Inténtalo de nuevo en un momento.');
    return url;
  }
}
