/** Precio de la suscripción: 80.000 pesos colombianos al mes (A3). Un solo lugar para el backend. */
export const PRECIO_MENSUAL_COP = 80_000;
export const MESES_POR_PAGO = 1;

/** Evento que se emite cuando un pago queda confirmado: único punto para quien reacciona al pago (A7, recibo, avisos). */
export const PAGO_CONFIRMADO = 'billing.payment_confirmed';
/** Evento que se emite cuando Bold rechaza un cobro. */
export const PAGO_FALLIDO = 'billing.payment_failed';

export interface PagoConfirmadoEvento {
  accountId: string;
  paymentId: string;
  amountCop: number;
  months: number;
  periodEnd: Date;
  /** Verdadero si es el primer pago aprobado de la cuenta (A7 crea ahí el pendiente del grupo de soporte). */
  primerPago: boolean;
}

export interface PagoFallidoEvento {
  accountId: string;
  paymentId: string;
  reason: string;
}

/** Quien envía el recibo por correo. Lo aporta A1; mientras no exista, el comprobante solo se ve en la app. */
export const RECEIPT_SENDER = Symbol('RECEIPT_SENDER');
export interface ReceiptSender {
  sendReceipt(input: { accountId: string; paymentId: string; amountCop: number; periodEnd: Date }): Promise<void>;
}
