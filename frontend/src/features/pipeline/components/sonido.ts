/** Campanita corta al ganar una venta (tres notas), con el audio del navegador: sin archivos ni dependencias. */
export default function campanita() {
  if (typeof window === "undefined") return;
  try {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    const ctx = new Audio();
    const notas = [523.25, 659.25, 783.99]; // do, mi, sol
    notas.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const vol = ctx.createGain();
      const inicio = ctx.currentTime + i * 0.11;
      osc.type = "sine";
      osc.frequency.value = hz;
      vol.gain.setValueAtTime(0.0001, inicio);
      vol.gain.exponentialRampToValueAtTime(0.18, inicio + 0.02);
      vol.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.45);
      osc.connect(vol).connect(ctx.destination);
      osc.start(inicio);
      osc.stop(inicio + 0.5);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* sin audio disponible: no pasa nada */
  }
}
