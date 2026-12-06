import { HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { env } from '../../config/env.js';
import { buscarDirecciones, GeocodingError, type Candidato } from './geocoding.js';

/** Tope de búsquedas por cuenta en cualquier minuto: sobra para atención humana y acota el gasto si algo se repite por error. */
export const MAX_BUSQUEDAS_POR_MINUTO = 30;
const VENTANA_MS = 60_000;

/**
 * Busca una dirección escrita («Calle 9 # 22-57», «Bogotá») en Google Maps. La llave vive solo aquí, en el servidor, y las
 * búsquedas se limitan por cuenta. El límite es en memoria: cuenta por instancia del servidor.
 */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);
  private readonly busquedas = new Map<string, number[]>();

  async search(address: string, city: string): Promise<Candidato[]> {
    const apiKey = env().GOOGLE_MAPS_API_KEY;
    if (!apiKey) throw new ServiceUnavailableException('La búsqueda de direcciones no está configurada. Avisa a quien administra el CRM.');
    this.tomarCupo(TenantContext.current().accountId);
    try {
      return await buscarDirecciones({ address, city }, { apiKey });
    } catch (e) {
      // Solo el motivo, nunca el texto del error ni la consulta: ahí viaja la llave.
      this.logger.warn(`Búsqueda de dirección fallida: ${e instanceof GeocodingError ? e.motivo : 'desconocido'}`);
      throw new ServiceUnavailableException('No se pudo consultar el mapa ahora. Intenta de nuevo en un momento.');
    }
  }

  /** Ventana deslizante por cuenta. Una búsqueda rechazada no se anota, así que insistir no alarga la espera. */
  private tomarCupo(accountId: string) {
    const ahora = Date.now();
    const recientes = (this.busquedas.get(accountId) ?? []).filter((t) => ahora - t < VENTANA_MS);
    if (recientes.length >= MAX_BUSQUEDAS_POR_MINUTO) {
      this.busquedas.set(accountId, recientes);
      throw new HttpException('Hiciste muchas búsquedas seguidas. Espera un momento y vuelve a intentar.', 429);
    }
    recientes.push(ahora);
    this.busquedas.set(accountId, recientes);
  }
}
