/** Marca (en sessionStorage) que deja el inicio de sesión para que la primera pantalla aparezca con el efecto de escala. */
export const ENTRADA_ESCALA_KEY = "redzy.entrada";

const SIN_CHAT_KEY = "redzy.entrada-sin-chat";
const VIGENCIA_MS = 30_000;

/** Tras iniciar sesión o cambiar de cuenta, la Bandeja se abre sin ningún chat elegido (vale unos segundos). */
export function marcarEntradaSinChat() {
  try {
    window.sessionStorage.setItem(SIN_CHAT_KEY, String(Date.now()));
  } catch {
    /* almacenamiento no disponible: se abre como siempre */
  }
}

/** ¿Se llegó a la Bandeja desde el inicio de sesión o el cambio de cuenta? Se gasta al leerla. */
export function consumirEntradaSinChat(): boolean {
  try {
    const marca = Number(window.sessionStorage.getItem(SIN_CHAT_KEY));
    window.sessionStorage.removeItem(SIN_CHAT_KEY);
    return marca > 0 && Date.now() - marca < VIGENCIA_MS;
  } catch {
    return false;
  }
}
