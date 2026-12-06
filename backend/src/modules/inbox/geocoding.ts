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

/** Busca «dirección, ciudad» en Colombia con la API de geocodificación de Google. Devuelve hasta tres coincidencias, o ninguna. */
export async function buscarDirecciones(
  { address, city }: { address: string; city: string },
  { apiKey, fetchFn = fetch }: { apiKey: string; fetchFn?: typeof fetch },
): Promise<Candidato[]> {
  const url = new URL(URL_GEOCODIFICACION);
  url.searchParams.set('address', `${address.trim()}, ${city.trim()}`);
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
  return (cuerpo.results as ResultadoGoogle[])
    .map(aCandidato)
    .filter((c): c is Candidato => c !== null)
    .slice(0, MAX_COINCIDENCIAS);
}
