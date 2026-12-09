/** Una coincidencia de Google Maps para la dirección escrita. `exact` es falso cuando solo se ubicó la zona (barrio, ciudad, calle sin número). */
export type Candidato = { address: string; latitude: number; longitude: number; exact: boolean };

/**
 * Fallo de la consulta a Google. El mensaje es fijo a propósito: la dirección de la consulta lleva la llave y el texto de
 * un error de red o de Google puede repetirla, así que nunca se copia nada de ahí.
 */
export class GeocodingError extends Error {
  constructor(readonly motivo: string) {
    super('No se pudo consultar el mapa');
    this.name = 'GeocodingError';
  }
}

const URL_GEOCODIFICACION = 'https://maps.googleapis.com/maps/api/geocode/json';
const MAX_COINCIDENCIAS = 3;
const MAX_ESPERA_MS = 8_000;
/** Tipos de ubicación de Google que apuntan a la dirección y no solo a la zona. */
const TIPOS_EXACTOS = new Set(['ROOFTOP', 'RANGE_INTERPOLATED']);

type ResultadoGoogle = {
  formatted_address?: unknown;
  partial_match?: unknown;
  geometry?: { location?: { lat?: unknown; lng?: unknown }; location_type?: unknown };
};

function aCandidato(r: ResultadoGoogle): Candidato | null {
  const lat = r.geometry?.location?.lat;
  const lng = r.geometry?.location?.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (typeof r.formatted_address !== 'string' || !r.formatted_address) return null;
  return { address: r.formatted_address, latitude: lat, longitude: lng, exact: TIPOS_EXACTOS.has(String(r.geometry?.location_type)) && r.partial_match !== true };
}

/** Datos de la unidad (conjunto, apartamento, torre…): el mapa no los conoce y suelen confundirlo. */
const DETALLES = /\b(conjunto|conj|apartamento|apto|apt|torre|casa|interior|barrio|edificio|edif|oficina|local|piso|bloque|etapa|manzana|urbanizaci[oó]n|urb|agrupaci[oó]n)\b.*$/i;

/**
 * Deja la dirección como la entiende mejor el mapa de Colombia: «35bis318A - 09» → «35 bis #318A-09», «Cll»/«Cra»/«Av» con su
 * nombre completo y «No.»/«Nro» como «#». Una dirección ya bien escrita queda igual.
 */
export function normalizarDireccion(texto: string): string {
  return texto
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(\d)\s*bis(?![a-z])/gi, '$1 bis')
    .replace(/\bbis\s*(?=\d)/gi, 'bis #')
    .replace(/\b(?:cll|clle|cl)\.?\s+(?=\d)/gi, 'Calle ')
    .replace(/\b(?:cra|crr|kra|kr|cr)\.?\s+(?=\d)/gi, 'Carrera ')
    .replace(/\b(?:av|avda)\.?\s+(?=(?:calle|carrera|cll|cra|\d))/gi, 'Avenida ')
    .replace(/\b(?:dg|diag)\.?\s+(?=\d)/gi, 'Diagonal ')
    .replace(/\b(?:tv|transv|trans)\.?\s+(?=\d)/gi, 'Transversal ')
    .replace(/\b(?:no|nro|n[°º])\.?\s*(?=\d)/gi, '# ')
    .replace(/#\s*#/g, '#')
    .replace(/([0-9a-z])\s+-\s+(?=\d)/gi, '$1-')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lo que va después de la calle y el número (conjunto, apto, barrio…), siempre que antes haya un número de puerta. */
function sinDetalles(direccion: string): string {
  const m = DETALLES.exec(direccion);
  if (!m || m.index === 0) return direccion;
  const cabeza = direccion.slice(0, m.index).replace(/[\s,;-]+$/, '');
  return /\d/.test(cabeza) ? cabeza : direccion;
}

/** Las consultas a probar, de la más precisa a la más literal, sin repetir: sin los datos de la unidad, completa y como se escribió. */
export function consultasDeDireccion(address: string, city: string): string[] {
  const original = address.trim();
  const limpia = normalizarDireccion(original);
  const calle = sinDetalles(limpia);
  const ciudad = city.trim();
  return [...new Set([calle, limpia, original].map((d) => `${d}, ${ciudad}`))];
}

async function consultar(consulta: string, apiKey: string, fetchFn: typeof fetch): Promise<Candidato[]> {
  const url = new URL(URL_GEOCODIFICACION);
  url.searchParams.set('address', consulta);
  url.searchParams.set('components', 'country:CO');
  url.searchParams.set('language', 'es');
  url.searchParams.set('region', 'co');
  url.searchParams.set('key', apiKey);

  let cuerpo: { status?: unknown; results?: unknown };
  try {
    const res = await fetchFn(url.toString(), { signal: AbortSignal.timeout(MAX_ESPERA_MS) });
    if (!res.ok) throw new GeocodingError(`http ${res.status}`);
    cuerpo = (await res.json()) as typeof cuerpo;
  } catch (e) {
    if (e instanceof GeocodingError) throw e;
    throw new GeocodingError('red');
  }

  if (cuerpo.status === 'ZERO_RESULTS') return [];
  if (cuerpo.status !== 'OK' || !Array.isArray(cuerpo.results)) throw new GeocodingError(`estado ${String(cuerpo.status)}`);
  return (cuerpo.results as ResultadoGoogle[]).map(aCandidato).filter((c): c is Candidato => c !== null);
}

/**
 * Busca «dirección, ciudad» en Colombia con la API de geocodificación de Google. Si la primera consulta no da un punto
 * exacto, prueba las otras formas de escribirla (hasta tres consultas) y se queda con lo mejor: primero lo exacto, sin
 * repetir el mismo punto. Devuelve hasta tres coincidencias, o ninguna.
 */
export async function buscarDirecciones(
  { address, city }: { address: string; city: string },
  { apiKey, fetchFn = fetch }: { apiKey: string; fetchFn?: typeof fetch },
): Promise<Candidato[]> {
  const encontrados: Candidato[] = [];
  const consultas = consultasDeDireccion(address, city);
  for (const [n, consulta] of consultas.entries()) {
    let nuevos: Candidato[];
    try {
      nuevos = await consultar(consulta, apiKey, fetchFn);
    } catch (e) {
      // Si la primera falla se avisa; si ya había algo de una consulta anterior, se muestra eso.
      if (n === 0 || !encontrados.length) throw e;
      break;
    }
    // Un punto que una consulta anterior ya trajo no se repite.
    const yaVistos = new Set(encontrados.map((c) => `${c.latitude.toFixed(4)},${c.longitude.toFixed(4)}`));
    for (const c of nuevos) {
      if (!yaVistos.has(`${c.latitude.toFixed(4)},${c.longitude.toFixed(4)}`)) encontrados.push(c);
    }
    if (encontrados.some((c) => c.exact)) break;
  }
  const exactas = encontrados.filter((c) => c.exact);
  return [...exactas, ...encontrados.filter((c) => !c.exact)].slice(0, MAX_COINCIDENCIAS);
}
