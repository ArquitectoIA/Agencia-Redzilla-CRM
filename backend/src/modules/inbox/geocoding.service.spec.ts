import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';

const entorno = vi.hoisted(() => ({ GOOGLE_MAPS_API_KEY: 'llave-de-prueba-xyz' }));
vi.mock('../../config/env.js', () => ({ env: () => entorno }));
const busqueda = vi.hoisted(() => ({ buscarDirecciones: vi.fn(async () => [{ address: 'Cl. 9 #22-57, Bogotá', latitude: 4.6, longitude: -74.1, exact: true }]) }));
vi.mock('./geocoding.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('./geocoding.js')>()), buscarDirecciones: busqueda.buscarDirecciones }));

import { GeocodingError } from './geocoding.js';
import { GeocodingService, MAX_BUSQUEDAS_POR_MINUTO } from './geocoding.service.js';

/** El servicio pone la llave, limita el gasto por cuenta y traduce los fallos a mensajes que se entienden. */
const como = <T>(fn: () => Promise<T>, accountId = 'acc-1') => TenantContext.run({ userId: 'u1', accountId, role: 'ADVISOR', isPlatformAdmin: false }, fn);

describe('Búsqueda de direcciones: el servicio', () => {
  beforeEach(() => {
    entorno.GOOGLE_MAPS_API_KEY = 'llave-de-prueba-xyz';
    busqueda.buscarDirecciones.mockClear();
    vi.useRealTimers();
  });

  it('busca con la llave del servidor y devuelve las coincidencias', async () => {
    const service = new GeocodingService();
    const r = await como(() => service.search('Calle 9 # 22-57', 'Bogotá'));
    expect(r[0]).toMatchObject({ address: 'Cl. 9 #22-57, Bogotá', exact: true });
    expect(busqueda.buscarDirecciones).toHaveBeenCalledWith({ address: 'Calle 9 # 22-57', city: 'Bogotá' }, expect.objectContaining({ apiKey: 'llave-de-prueba-xyz' }));
  });

  it('sin llave configurada avisa con claridad y no llama a Google', async () => {
    entorno.GOOGLE_MAPS_API_KEY = '';
    const service = new GeocodingService();
    await expect(como(() => service.search('Calle 9 # 22-57', 'Bogotá'))).rejects.toThrow(ServiceUnavailableException);
    await expect(como(() => service.search('Calle 9 # 22-57', 'Bogotá'))).rejects.toThrow(/no está configurada/);
    expect(busqueda.buscarDirecciones).not.toHaveBeenCalled();
  });

  it('un fallo de Google se explica sin mostrar detalles ni la llave', async () => {
    busqueda.buscarDirecciones.mockRejectedValueOnce(new GeocodingError('estado REQUEST_DENIED'));
    const service = new GeocodingService();
    const error = (await como(() => service.search('Calle 9 # 22-57', 'Bogotá')).catch((e) => e)) as HttpException;
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.message).toMatch(/No se pudo consultar el mapa/);
    expect(error.message).not.toContain('REQUEST_DENIED');
    expect(error.message).not.toContain('llave-de-prueba-xyz');
  });

  it('el máximo del minuto pasa, y la búsqueda siguiente espera sin llamar a Google', async () => {
    const service = new GeocodingService();
    for (let i = 0; i < MAX_BUSQUEDAS_POR_MINUTO; i++) await como(() => service.search('Calle 9 # 22-57', 'Bogotá'));
    expect(busqueda.buscarDirecciones).toHaveBeenCalledTimes(MAX_BUSQUEDAS_POR_MINUTO);
    const error = (await como(() => service.search('Calle 9 # 22-57', 'Bogotá')).catch((e) => e)) as HttpException;
    expect(error.getStatus()).toBe(429);
    expect(error.message).toMatch(/Espera/);
    expect(busqueda.buscarDirecciones).toHaveBeenCalledTimes(MAX_BUSQUEDAS_POR_MINUTO);
  });

  it('el límite es de cada cuenta: otra cuenta sigue buscando', async () => {
    const service = new GeocodingService();
    for (let i = 0; i < MAX_BUSQUEDAS_POR_MINUTO; i++) await como(() => service.search('Calle 9 # 22-57', 'Bogotá'), 'acc-1');
    await expect(como(() => service.search('Calle 9 # 22-57', 'Bogotá'), 'acc-2')).resolves.toBeDefined();
  });

  it('pasado el minuto se vuelve a poder buscar', async () => {
    vi.useFakeTimers();
    const service = new GeocodingService();
    for (let i = 0; i < MAX_BUSQUEDAS_POR_MINUTO; i++) await como(() => service.search('Calle 9 # 22-57', 'Bogotá'));
    await expect(como(() => service.search('Calle 9 # 22-57', 'Bogotá'))).rejects.toThrow();
    vi.advanceTimersByTime(61_000);
    await expect(como(() => service.search('Calle 9 # 22-57', 'Bogotá'))).resolves.toBeDefined();
  });

  it('insistir con el cupo agotado no alarga la espera: al vencer las primeras, se puede buscar', async () => {
    vi.useFakeTimers();
    const service = new GeocodingService();
    for (let i = 0; i < MAX_BUSQUEDAS_POR_MINUTO; i++) await como(() => service.search('Calle 9 # 22-57', 'Bogotá'));
    vi.advanceTimersByTime(30_000);
    for (let i = 0; i < MAX_BUSQUEDAS_POR_MINUTO; i++) await como(() => service.search('Calle 9 # 22-57', 'Bogotá')).catch(() => undefined);
    vi.advanceTimersByTime(31_000);
    await expect(como(() => service.search('Calle 9 # 22-57', 'Bogotá'))).resolves.toBeDefined();
  });

  it('una búsqueda rechazada por el límite no cuenta como una nueva', async () => {
    const service = new GeocodingService();
    for (let i = 0; i < MAX_BUSQUEDAS_POR_MINUTO + 5; i++) await como(() => service.search('Calle 9 # 22-57', 'Bogotá')).catch(() => undefined);
    expect(busqueda.buscarDirecciones).toHaveBeenCalledTimes(MAX_BUSQUEDAS_POR_MINUTO);
  });
});
