/**
 * Sonidos suaves del embudo, hechos con el audio del navegador (sin archivos ni dependencias).
 * - `sonidoSoltar`: un «pop» breve al dejar una tarjeta en otra columna.
 * - `sonidoColumna`: dos notas suaves al soltar una columna en su nuevo sitio.
 * - `campanita` (por defecto): tres notas al ganar una venta.
 */
let contexto: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Clase = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Clase) return null;
    contexto ??= new Clase();
    if (contexto.state === "suspended") void contexto.resume();
    return contexto;
  } catch {
    return null; // sin audio disponible: no pasa nada
  }
}

function nota(ctx: AudioContext, hz: number, inicio: number, duracion: number, volumen: number, tipo: OscillatorType = "sine", hastaHz?: number) {
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = tipo;
  osc.frequency.setValueAtTime(hz, inicio);
  if (hastaHz) osc.frequency.exponentialRampToValueAtTime(hastaHz, inicio + duracion);
  vol.gain.setValueAtTime(0.0001, inicio);
  vol.gain.exponentialRampToValueAtTime(volumen, inicio + 0.015);
  vol.gain.exponentialRampToValueAtTime(0.0001, inicio + duracion);
  osc.connect(vol).connect(ctx.destination);
  osc.start(inicio);
  osc.stop(inicio + duracion + 0.05);
}

/** Tarjeta dejada en una columna: «pop» corto y agradable. */
export function sonidoSoltar() {
  const ctx = audio();
  if (!ctx) return;
  const t = ctx.currentTime;
  nota(ctx, 520, t, 0.16, 0.14, "sine", 780);
  nota(ctx, 1040, t + 0.02, 0.1, 0.04, "sine");
}

/** Columna soltada en su nuevo sitio: dos notas suaves que suben. */
export function sonidoColumna() {
  const ctx = audio();
  if (!ctx) return;
  const t = ctx.currentTime;
  nota(ctx, 392, t, 0.22, 0.11, "triangle");
  nota(ctx, 587.33, t + 0.1, 0.3, 0.11, "triangle");
}

/** Venta ganada: campanita de tres notas (do, mi, sol). */
export default function campanita() {
  const ctx = audio();
  if (!ctx) return;
  [523.25, 659.25, 783.99].forEach((hz, i) => nota(ctx, hz, ctx.currentTime + i * 0.11, 0.45, 0.18));
}
