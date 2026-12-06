export type Coordenadas = { latitude: number; longitude: number };

/** Un número con decimales normales: JavaScript escribe «1e-7» a los muy pequeños y Google Maps no lo entiende. */
function comoDecimal(n: number): string {
  return n.toFixed(10).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** El enlace que abre esa posición en Google Maps. */
export function enlaceDeMapa({ latitude, longitude }: Coordenadas): string {
  return `https://www.google.com/maps?q=${comoDecimal(latitude)},${comoDecimal(longitude)}`;
}

/** Lo que se manda al servidor: las coordenadas y, solo si se escribieron, el nombre y la dirección sin espacios de más. */
export function ubicacionParaEnviar({ latitude, longitude }: Coordenadas, nombre: string, direccion: string): { latitude: number; longitude: number; name?: string; address?: string } {
  const name = nombre.trim();
  const address = direccion.trim();
  return { latitude, longitude, ...(name ? { name } : {}), ...(address ? { address } : {}) };
}
