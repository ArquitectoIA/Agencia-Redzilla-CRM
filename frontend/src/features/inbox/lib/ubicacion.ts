export type Coordenadas = { latitude: number; longitude: number };

const NUMERO = "-?\\d+(?:\\.\\d+)?";

/** Un par de números es una posición del mapa solo si son finitos y caben en la Tierra. */
function enElMapa(latitude: number, longitude: number): Coordenadas | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

/**
 * Lee las coordenadas que alguien pega: lo que copia Google Maps con clic derecho («4.6533, -74.0836»), números separados
 * por espacio, con coma decimal separados por punto y coma («4,6533; -74,0836») o un enlace de Google Maps. Si no se
 * entiende, o cae fuera del mapa, devuelve `null`: nunca se adivina una posición.
 */
export function interpretarCoordenadas(texto: string): Coordenadas | null {
  const t = texto.trim();
  if (!t) return null;

  // Un enlace de Google Maps: «@lat,lng,17z» o «?q=lat,lng» / «?ll=lat,lng».
  const enlace = t.match(new RegExp(`@(${NUMERO}),(${NUMERO})`)) ?? t.match(new RegExp(`[?&](?:q|ll)=(${NUMERO}),(${NUMERO})`));
  if (enlace) return enElMapa(Number(enlace[1]), Number(enlace[2]));

  // Con punto y coma la coma es la decimal.
  if (t.includes(";")) {
    const partes = t.split(";").map((p) => p.trim().replace(",", "."));
    if (partes.length !== 2 || !partes.every((p) => new RegExp(`^${NUMERO}$`).test(p))) return null;
    return enElMapa(Number(partes[0]), Number(partes[1]));
  }

  const par = t.match(new RegExp(`^(${NUMERO})(?:\\s*,\\s*|\\s+)(${NUMERO})$`));
  return par ? enElMapa(Number(par[1]), Number(par[2])) : null;
}

/** Un número con decimales normales: JavaScript escribe «1e-7» a los muy pequeños y Google Maps no lo entiende. */
function comoDecimal(n: number): string {
  return n.toFixed(10).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** Las coordenadas escritas como se pegan en el campo («lat, lng»), siempre con decimales normales para poder volver a leerlas. */
export function textoDeCoordenadas({ latitude, longitude }: Coordenadas): string {
  return `${comoDecimal(latitude)}, ${comoDecimal(longitude)}`;
}

/** El enlace que abre esa posición en Google Maps. */
export function enlaceDeMapa({ latitude, longitude }: Coordenadas): string {
  return `https://www.google.com/maps?q=${comoDecimal(latitude)},${comoDecimal(longitude)}`;
}

/** Qué decirle a la persona cuando el navegador no pudo darle su posición (códigos de `GeolocationPositionError`). */
export function motivoDeFalloDeGps(codigo: number | undefined): string {
  switch (codigo) {
    case 1:
      return "El navegador no tiene permiso para ver tu ubicación. Permítelo en el candado de la barra de direcciones o escribe las coordenadas.";
    case 2:
      return "No se pudo saber dónde estás. Escribe las coordenadas del lugar.";
    case 3:
      return "Tardó demasiado en encontrar tu ubicación. Inténtalo otra vez o escribe las coordenadas.";
    default:
      return "No se pudo obtener tu ubicación. Escribe las coordenadas del lugar.";
  }
}

/** Lo que se manda al servidor: las coordenadas y, solo si se escribieron, el nombre y la dirección sin espacios de más. */
export function ubicacionParaEnviar({ latitude, longitude }: Coordenadas, nombre: string, direccion: string): { latitude: number; longitude: number; name?: string; address?: string } {
  const name = nombre.trim();
  const address = direccion.trim();
  return { latitude, longitude, ...(name ? { name } : {}), ...(address ? { address } : {}) };
}
