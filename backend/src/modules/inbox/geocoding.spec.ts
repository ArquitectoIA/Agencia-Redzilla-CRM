import { buscarDirecciones, consultasDeDireccion, GeocodingError, normalizarDireccion } from './geocoding.js';

/** Buscar una dirección en Google Maps: la consulta que se arma y cómo se entiende la respuesta. Google se simula siempre. */
const LLAVE = 'llave-secreta-de-prueba-123';

function google(body: unknown, init: { ok?: boolean; status?: number } = {}) {
  return vi.fn(async (_url: string | URL, _init?: RequestInit) => ({ ok: init.ok ?? true, status: init.status ?? 200, json: async () => body }) as unknown as Response);
}
const resultado = (over: Record<string, unknown> = {}, location_type = 'ROOFTOP', lat = 4.6533, lng = -74.0836) => ({
  formatted_address: 'Cl. 9 #22-57, Bogotá, Colombia',
  geometry: { location: { lat, lng }, location_type },
  ...over,
});
const buscar = (fetchFn: ReturnType<typeof google>, input = { address: 'Calle 9 # 22-57', city: 'Bogotá' }) => buscarDirecciones(input, { apiKey: LLAVE, fetchFn: fetchFn as unknown as typeof fetch });

describe('Buscar una dirección: la consulta', () => {
  it('manda dirección y ciudad, limitado a Colombia, en español y con la llave', async () => {
    const f = google({ status: 'OK', results: [resultado()] });
    await buscar(f);
    const url = new URL(String(f.mock.calls[0]![0]));
    expect(url.origin + url.pathname).toBe('https://maps.googleapis.com/maps/api/geocode/json');
    expect(url.searchParams.get('address')).toBe('Calle 9 # 22-57, Bogotá');
    expect(url.searchParams.get('components')).toBe('country:CO');
    expect(url.searchParams.get('language')).toBe('es');
    expect(url.searchParams.get('region')).toBe('co');
    expect(url.searchParams.get('key')).toBe(LLAVE);
  });

  it('quita los espacios de más de lo que escribió la persona', async () => {
    const f = google({ status: 'OK', results: [] });
    await buscar(f, { address: '  Calle 9 # 22-57  ', city: '  Bogotá ' });
    expect(new URL(String(f.mock.calls[0]![0])).searchParams.get('address')).toBe('Calle 9 # 22-57, Bogotá');
  });

  it('espera como máximo unos segundos', async () => {
    const f = google({ status: 'OK', results: [] });
    await buscar(f);
    expect(f.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('Buscar una dirección: la respuesta', () => {
  it('devuelve la dirección que entendió el mapa y las coordenadas', async () => {
    const r = await buscar(google({ status: 'OK', results: [resultado()] }));
    expect(r).toEqual([{ address: 'Cl. 9 #22-57, Bogotá, Colombia', latitude: 4.6533, longitude: -74.0836, exact: true }]);
  });

  it('devuelve como máximo tres coincidencias', async () => {
    const r = await buscar(google({ status: 'OK', results: [1, 2, 3, 4, 5].map((i) => resultado({ formatted_address: `Dirección ${i}` })) }));
    expect(r.map((c) => c.address)).toEqual(['Dirección 1', 'Dirección 2', 'Dirección 3']);
  });

  it('es exacta con ROOFTOP y RANGE_INTERPOLATED; aproximada con el resto', async () => {
    const r = await buscar(google({ status: 'OK', results: ['ROOFTOP', 'RANGE_INTERPOLATED', 'GEOMETRIC_CENTER', 'APPROXIMATE'].map((t) => resultado({}, t)) }));
    // Solo se ven tres, pero las tres primeras ya muestran los dos casos.
    expect(r.map((c) => c.exact)).toEqual([true, true, false]);
    const aprox = await buscar(google({ status: 'OK', results: [resultado({}, 'APPROXIMATE')] }));
    expect(aprox[0]!.exact).toBe(false);
  });

  it('una coincidencia parcial nunca es exacta, aunque Google diga ROOFTOP', async () => {
    const r = await buscar(google({ status: 'OK', results: [resultado({ partial_match: true }, 'ROOFTOP')] }));
    expect(r[0]!.exact).toBe(false);
  });

  it('sin resultados devuelve una lista vacía, no un error', async () => {
    expect(await buscar(google({ status: 'ZERO_RESULTS', results: [] }))).toEqual([]);
  });

  it('descarta las coincidencias con coordenadas que no valen', async () => {
    const r = await buscar(google({ status: 'OK', results: [resultado({}, 'ROOFTOP', Number.NaN, 1), resultado({}, 'ROOFTOP', 95, 1), resultado({ formatted_address: 'Buena' })] }));
    expect(r.map((c) => c.address)).toEqual(['Buena']);
  });

  it('las coordenadas en cero valen', async () => {
    const r = await buscar(google({ status: 'OK', results: [resultado({}, 'ROOFTOP', 0, 0)] }));
    expect(r[0]).toMatchObject({ latitude: 0, longitude: 0 });
  });
});

describe('Buscar una dirección: cuando Google falla', () => {
  it.each(['REQUEST_DENIED', 'OVER_QUERY_LIMIT', 'OVER_DAILY_LIMIT', 'INVALID_REQUEST', 'UNKNOWN_ERROR'])('el estado %s es un error de consulta', async (status) => {
    await expect(buscar(google({ status, results: [] }))).rejects.toBeInstanceOf(GeocodingError);
  });

  it('una respuesta HTTP que no es 200 es un error', async () => {
    await expect(buscar(google({}, { ok: false, status: 500 }))).rejects.toBeInstanceOf(GeocodingError);
  });

  it('un fallo de red o un tiempo agotado es un error', async () => {
    const f = vi.fn(async () => {
      throw new Error('fetch failed: https://maps.googleapis.com/maps/api/geocode/json?key=' + LLAVE);
    });
    await expect(buscarDirecciones({ address: 'x y z', city: 'Bogotá' }, { apiKey: LLAVE, fetchFn: f as unknown as typeof fetch })).rejects.toBeInstanceOf(GeocodingError);
  });

  it('el mensaje del error nunca trae la llave ni la dirección de la consulta', async () => {
    const f = vi.fn(async () => {
      throw new Error('fetch failed: https://maps.googleapis.com/maps/api/geocode/json?key=' + LLAVE);
    });
    const error = (await buscarDirecciones({ address: 'x y z', city: 'Bogotá' }, { apiKey: LLAVE, fetchFn: f as unknown as typeof fetch }).catch((e) => e)) as Error;
    expect(String(error.message)).not.toContain(LLAVE);
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(LLAVE);
    const denegado = await buscar(google({ status: 'REQUEST_DENIED', error_message: `The provided API key ${LLAVE} is invalid`, results: [] })).catch((e) => e as Error);
    expect(JSON.stringify(denegado, Object.getOwnPropertyNames(denegado))).not.toContain(LLAVE);
  });
});

describe('Buscar una dirección: escribirla como la entiende el mapa', () => {
  it('una dirección ya bien escrita no cambia', () => {
    expect(normalizarDireccion('Calle 9 # 22-57')).toBe('Calle 9 # 22-57');
    expect(consultasDeDireccion('Calle 9 # 22-57', 'Bogotá')).toEqual(['Calle 9 # 22-57, Bogotá']);
  });

  it('separa «bis», pone el guion y el # y completa las abreviaturas', () => {
    expect(normalizarDireccion('Calle 35bis318A - 09')).toBe('Calle 35 bis #318A-09');
    expect(normalizarDireccion('Cra 15 No 80-12')).toBe('Carrera 15 # 80-12');
    expect(normalizarDireccion('cll 45 # 20 - 10')).toBe('Calle 45 # 20-10');
    expect(normalizarDireccion('Av cra 68 # 12-30')).toBe('Avenida Carrera 68 # 12-30');
  });

  it('prueba primero sin los datos del conjunto, luego completa y por último como se escribió', () => {
    expect(consultasDeDireccion('Calle 35 bis #18A - 09 conjunto corte real 1', 'Girón')).toEqual([
      'Calle 35 bis #18A-09, Girón',
      'Calle 35 bis #18A-09 conjunto corte real 1, Girón',
      'Calle 35 bis #18A - 09 conjunto corte real 1, Girón',
    ]);
  });

  it('si el nombre del conjunto es lo único que hay, no lo quita', () => {
    expect(consultasDeDireccion('Conjunto Corte Real 1', 'Girón')).toEqual(['Conjunto Corte Real 1, Girón']);
  });

  it('si la primera consulta da un punto exacto, no hace más consultas', async () => {
    const f = google({ status: 'OK', results: [resultado()] });
    await buscar(f, { address: 'Calle 9 # 22-57 apto 301', city: 'Bogotá' });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('si no es exacta, prueba la siguiente forma y deja primero lo exacto, sin repetir puntos', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ status: 'OK', results: [resultado({ formatted_address: 'Zona' }, 'APPROXIMATE', 7.07, -73.17)] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ status: 'OK', results: [resultado({ formatted_address: 'Zona otra vez' }, 'APPROXIMATE', 7.07, -73.17), resultado({ formatted_address: 'Exacta' }, 'ROOFTOP', 7.0712, -73.1698)] }) });
    const r = await buscar(f as never, { address: 'Cll 35bis318A - 09 conjunto corte real 1', city: 'Girón' });
    expect(f).toHaveBeenCalledTimes(2);
    expect(r.map((c) => c.address)).toEqual(['Exacta', 'Zona']);
  });

  it('si una consulta posterior falla pero ya había algo, devuelve lo que había', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ status: 'OK', results: [resultado({}, 'APPROXIMATE')] }) })
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    const r = await buscar(f as never, { address: 'Calle 9 # 22-57 apto 301', city: 'Bogotá' });
    expect(r).toHaveLength(1);
  });
});
