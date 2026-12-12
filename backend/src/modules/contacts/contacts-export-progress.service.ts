import { Injectable } from '@nestjs/common';

/** Una línea del avance: un contacto cuyo chat se está leyendo, o un archivo que entra al zip. */
export interface LineaDeAvance {
  tipo: 'chat' | 'archivo';
  texto: string;
  /** Chat: cuántos mensajes tiene. Archivo: la carpeta donde queda. */
  detalle: string;
}

export interface AvanceDeExportacion {
  total: number;
  hechos: number;
  terminado: boolean;
  /** Las últimas líneas, de la más nueva a la más vieja. */
  recientes: LineaDeAvance[];
}

/** Cuántas líneas recientes se guardan: las que la pantalla muestra corriendo, como al copiar archivos. */
const MAX_RECIENTES = 8;
/** Pasado este tiempo sin tocarse, el avance se descarta. */
const VIGENCIA_MS = 15 * 60_000;

interface Registro extends AvanceDeExportacion {
  tocado: number;
}

/**
 * Avance en vivo de una exportación con chats: la pantalla lo consulta cada medio segundo y muestra qué contacto y qué archivo va.
 * Vive en la memoria de este servidor: es solo para mirar, nunca para decidir nada. Si la consulta cae en otra copia del servidor,
 * no hay datos y la pantalla sigue con la barra sola.
 */
@Injectable()
export class ContactsExportProgressService {
  private readonly registros = new Map<string, Registro>();

  private llave(accountId: string, exportId: string) {
    return `${accountId}:${exportId}`;
  }

  private limpiar(ahora: number) {
    for (const [k, r] of this.registros) if (ahora - r.tocado > VIGENCIA_MS) this.registros.delete(k);
  }

  iniciar(accountId: string, exportId: string, total: number) {
    const ahora = Date.now();
    this.limpiar(ahora);
    this.registros.set(this.llave(accountId, exportId), { total, hechos: 0, terminado: false, recientes: [], tocado: ahora });
  }

  /** Empieza a leer el chat de un contacto. */
  chat(accountId: string, exportId: string, nombre: string, mensajes: number, hechos: number) {
    const r = this.registros.get(this.llave(accountId, exportId));
    if (!r) return;
    r.hechos = hechos;
    this.agregar(r, { tipo: 'chat', texto: nombre, detalle: mensajes === 1 ? '1 mensaje' : `${mensajes} mensajes` });
  }

  /** Un archivo entró al zip. */
  archivo(accountId: string, exportId: string, nombre: string, carpeta: string) {
    const r = this.registros.get(this.llave(accountId, exportId));
    if (r) this.agregar(r, { tipo: 'archivo', texto: nombre, detalle: carpeta });
  }

  terminar(accountId: string, exportId: string) {
    const r = this.registros.get(this.llave(accountId, exportId));
    if (!r) return;
    r.terminado = true;
    r.hechos = r.total;
    r.tocado = Date.now();
  }

  leer(accountId: string, exportId: string): AvanceDeExportacion | null {
    const r = this.registros.get(this.llave(accountId, exportId));
    if (!r) return null;
    const { tocado: _tocado, ...avance } = r;
    return avance;
  }

  private agregar(r: Registro, linea: LineaDeAvance) {
    r.recientes = [linea, ...r.recientes].slice(0, MAX_RECIENTES);
    r.tocado = Date.now();
  }
}
