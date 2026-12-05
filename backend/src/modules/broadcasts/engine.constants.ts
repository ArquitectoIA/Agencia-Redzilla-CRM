import { env } from '../../config/env.js';

/** Cola propia del motor: el chat (`inbound-messages`) nunca comparte cola ni trabajadores con las difusiones (M31). */
export const BROADCASTS_QUEUE = env().BROADCASTS_QUEUE_NAME;

/** Llave de inyección de las opciones del motor (las pruebas la reemplazan para ir más rápido). */
export const BROADCAST_ENGINE_OPTIONS = 'BROADCAST_ENGINE_OPTIONS';

export interface EngineOptions {
  /** Filas que un trabajo reclama de una vez. */
  claimSize: number;
  /** Envíos a Meta en vuelo a la vez en todo el proceso. */
  sendConcurrency: number;
  /** Envíos que se empiezan por segundo en todo el proceso. */
  sendsPerSecond: number;
}

/** Difusiones que se procesan a la vez en el proceso (cada una es un trabajo de la cola). */
export const JOBS_CONCURRENCY = 4;

/**
 * Ritmo de envío: un cuidado técnico del servidor para no saturar, NO una regla de negocio. No hay horario, cupo ni pausa
 * (spec): una difusión sale un domingo a las 23:00 igual que un martes a las 10:00.
 *
 * Fuente de la cifra de Meta: la documentación de la Cloud API (developers.facebook.com/docs/whatsapp/cloud-api/overview)
 * dice que un número de negocio envía hasta 80 mensajes por segundo por defecto, con mejoras de capacidad bajo pedido.
 * Leída el 2026-12-05 con una herramienta de lectura de páginas (resumen, no copia literal): SIN VERIFICAR a mano contra
 * la página original. El límite de Meta es por número y aquí se cuenta por proceso, así que se usa una CUARTA parte (20)
 * para que varios procesos o varios canales a la vez sigan por debajo. El 20 es una decisión nuestra, no una cifra de Meta.
 */
export const META_DOCUMENTED_MESSAGES_PER_SECOND = 80;

/**
 * 6 envíos en vuelo: cada uno pide a lo sumo una conexión de la base a la vez (el envío a Meta no tiene la conexión
 * ocupada), así que el motor ocupa como mucho 6 de las 20 del grupo (`DB_POOL_MAX`) y el chat (cola de entrada con 8,
 * rutas HTTP) conserva el resto (R35).
 */
export const DEFAULT_ENGINE_OPTIONS: EngineOptions = {
  claimSize: 20,
  sendConcurrency: 6,
  sendsPerSecond: META_DOCUMENTED_MESSAGES_PER_SECOND / 4,
};

/**
 * Topes por edad para que nada quede atascado para siempre (no hay contador de intentos: no se guarda ninguno, se usa la edad).
 * Una difusión que empezó hace más de 24 h y en las últimas 24 h no reclamó, envió ni falló ninguna fila ya no reintenta: sus
 * filas que volverían a salir o que no avanzan pasan a `FAILED` con el motivo fijo «no se pudo enviar», y la difusión se cierra.
 * (Mide el avance, no solo la edad: una difusión sana que espera turno no se toca.) Una programada que lleva más de 1 h desde
 * su hora lanzando una excepción al arrancar se cancela (motivo `NOT_READY` en la auditoría).
 */
export const GIVE_UP_AFTER_MS = 24 * 3_600_000;
export const SCHEDULED_GIVE_UP_AFTER_MS = 3_600_000;
