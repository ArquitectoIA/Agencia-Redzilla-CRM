/**
 * El tono de «mensaje nuevo». Dos partes sin dependencias, para poder probar la decisión sin navegador:
 * `debeSonar` decide (pura, con la hora que se le pasa) y `sonarMensaje` lo hace sonar (nunca lanza).
 */

/** Cada cuánto como máximo suena el tono: por chat y en general, para que una ráfaga no sea una avalancha. */
export const TOPE_POR_CHAT_MS = 5_000;
export const TOPE_GENERAL_MS = 2_000;

export interface DatosDelTono {
  /** El mensaje que llegó. */
  mensaje: { direction: string; senderType: string; conversationId: string };
  /** ¿La persona tiene ese chat abierto y la pestaña a la vista? Con la pestaña en segundo plano no lo está mirando. */
  abiertaYVisible: boolean;
  /** El chat está silenciado para esta persona ahora. */
  chatSilenciado: boolean;
  /** El interruptor general de silencio está encendido. */
  silencioTotal: boolean;
  ahora: number;
  /** Cuándo sonó por última vez, en general y por chat (null si nunca). */
  ultimoGeneral: number | null;
  ultimoDelChat: number | null;
}

/** ¿Debe sonar el tono por este mensaje? Solo si es de un contacto y nada lo calla. */
export function debeSonar(d: DatosDelTono): boolean {
  if (d.mensaje.direction !== "INBOUND" || d.mensaje.senderType !== "CONTACT") return false;
  if (d.silencioTotal || d.chatSilenciado || d.abiertaYVisible) return false;
  if (d.ultimoGeneral !== null && d.ahora - d.ultimoGeneral < TOPE_GENERAL_MS) return false;
  if (d.ultimoDelChat !== null && d.ahora - d.ultimoDelChat < TOPE_POR_CHAT_MS) return false;
  return true;
}

let contexto: AudioContext | null = null;

/** Despierta el audio en el primer toque de la persona: el navegador no deja sonar antes de eso. */
export function prepararSonido() {
  if (typeof window === "undefined" || contexto) return;
  const Constructor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) return;
  try {
    contexto = new Constructor();
  } catch {
    contexto = null;
  }
}

/** Reproducción real del tono (dos notas cortas). */
function reproducirTono(): void {
  try {
    if (!contexto) prepararSonido();
    const ctx = contexto;
    if (!ctx) return;
    void ctx.resume?.();
    const inicio = ctx.currentTime;
    for (const [i, frecuencia] of [880, 1318].entries()) {
      const oscilador = ctx.createOscillator();
      const volumen = ctx.createGain();
      oscilador.type = "sine";
      oscilador.frequency.value = frecuencia;
      const desde = inicio + i * 0.12;
      volumen.gain.setValueAtTime(0.0001, desde);
      volumen.gain.exponentialRampToValueAtTime(0.18, desde + 0.02);
      volumen.gain.exponentialRampToValueAtTime(0.0001, desde + 0.16);
      oscilador.connect(volumen).connect(ctx.destination);
      oscilador.start(desde);
      oscilador.stop(desde + 0.18);
    }
  } catch {
    /* Sin permiso o sin audio: el mensaje llega igual, solo sin tono. */
  }
}

/** Hace sonar el tono. Nunca lanza un error. */
export function sonarMensaje(): void {
  try {
    reproducirTono();
  } catch {
    /* nada */
  }
}
