export type Coordenadas = { latitude: number; longitude: number };

/** Un número con decimales normales: JavaScript escribe «1e-7» a los muy pequeños y Google Maps no lo entiende. */
function comoDecimal(n: number): string {
  return n.toFixed(10).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** El enlace que abre esa posición en Google Maps. */
export function enlaceDeMapa({ latitude, longitude }: Coordenadas): string {
  return `https://www.google.com/maps?q=${comoDecimal(latitude)},${comoDecimal(longitude)}`;
}

/** Mapa pequeño con el pin rojo en ese punto, para mostrarlo dentro de la ventana (no necesita llave). */
export function mapaIncrustado({ latitude, longitude }: Coordenadas): string {
  return `https://maps.google.com/maps?q=${comoDecimal(latitude)},${comoDecimal(longitude)}&z=16&output=embed`;
}

/** Lo que se manda al servidor: las coordenadas y, solo si se escribieron, el nombre y la dirección sin espacios de más. */
export function ubicacionParaEnviar({ latitude, longitude }: Coordenadas, nombre: string, direccion: string): { latitude: number; longitude: number; name?: string; address?: string } {
  const name = nombre.trim();
  const address = direccion.trim();
  return { latitude, longitude, ...(name ? { name } : {}), ...(address ? { address } : {}) };
}

/** Qué decirle a la persona cuando el navegador no pudo darle su posición (códigos de `GeolocationPositionError`). */
export function motivoDeFalloDeGps(codigo: number | undefined): string {
  switch (codigo) {
    case 1:
      return "El navegador no tiene permiso para ver tu ubicación. Permítelo en el candado de la barra de direcciones, o usa «Lugares guardados» o «Lugar nuevo».";
    case 2:
      return "No se pudo saber dónde estás. Usa «Lugares guardados» o busca el sitio en «Lugar nuevo».";
    case 3:
      return "Tardó demasiado en encontrar tu ubicación. Inténtalo otra vez, o usa «Lugares guardados» o «Lugar nuevo».";
    default:
      return "No se pudo obtener tu ubicación. Usa «Lugares guardados» o busca el sitio en «Lugar nuevo».";
  }
}
