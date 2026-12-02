/** Contraseña de demostración publicada en el repositorio: solo vale fuera de producción. */
export const PUBLIC_DEV_PASSWORD = 'Redzy2026!';
export const SEED_PASSWORD_MIN_LENGTH = 12;

/**
 * Contraseña con la que la semilla crea los usuarios de demostración.
 * En producción es obligatoria, privada y de al menos 12 caracteres visibles: nunca cae a la pública.
 */
export function resolveSeedPassword(env: { NODE_ENV?: string; SEED_PASSWORD?: string }): string {
  const given = env.SEED_PASSWORD;
  if (env.NODE_ENV === 'production') {
    if (!given || given.trim().length < SEED_PASSWORD_MIN_LENGTH) {
      throw new Error(`En producción define SEED_PASSWORD (mínimo ${SEED_PASSWORD_MIN_LENGTH} caracteres): no se siembra con la contraseña pública.`);
    }
    return given;
  }
  return given || PUBLIC_DEV_PASSWORD;
}
