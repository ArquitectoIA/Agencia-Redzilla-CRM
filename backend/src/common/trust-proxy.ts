/**
 * Detrás del proxy inverso (Traefik) la IP del cliente llega en X-Forwarded-For.
 * Sin esto, el límite de velocidad cuenta a todos los usuarios como una sola IP (la del proxy).
 * Solo se activa en producción y con un único salto: confiar en más permitiría falsificar la IP.
 */
export function applyTrustProxy(app: { set(setting: string, value: unknown): unknown }, nodeEnv: string): void {
  if (nodeEnv === 'production') app.set('trust proxy', 1);
}
