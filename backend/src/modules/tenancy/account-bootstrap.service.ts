import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { SYSTEM_TAGS, SYSTEM_TAG_CATEGORY } from '../tags/system-tags.js';

/** Valores por defecto que ya funcionan para una cuenta nueva (PDF: «valores por defecto que ya funcionan»). */
export const DEFAULT_STAGES = [
  { name: 'Nuevo', probability: 5, kind: 'OPEN' as const, color: '#71717a' },
  { name: 'Calificado', probability: 25, kind: 'OPEN' as const, isQualified: true, color: '#3b82f6' },
  { name: 'Propuesta', probability: 50, kind: 'OPEN' as const, color: '#8b5cf6' },
  { name: 'Proceso de cierre', probability: 75, kind: 'OPEN' as const, color: '#f59e0b' },
  { name: 'Ganado', probability: 100, kind: 'WON' as const, color: '#16a34a' },
  { name: 'Perdido', probability: 0, kind: 'LOST' as const, color: '#dc2626' },
];

/** Columnas de un embudo libre nuevo: pasos de proceso, sin probabilidad ni dinero. */
export const DEFAULT_FREE_STAGES = [
  { name: 'Por hacer', probability: 0, kind: 'OPEN' as const, flow: true, color: '#71717a' },
  { name: 'En proceso', probability: 0, kind: 'OPEN' as const, flow: true, color: '#3b82f6' },
  { name: 'Terminado', probability: 0, kind: 'OPEN' as const, flow: true, color: '#16a34a' },
];

export const DEFAULT_LOST_REASONS = ['Precio', 'Eligió a la competencia', 'No respondió', 'No era el momento', 'Otro'];

export const DEFAULT_TAGS = [
  { name: 'Interesado', color: '#16a34a', category: 'intención' },
  { name: 'Pregunta precio', color: '#f59e0b', category: 'intención' },
  { name: 'Objeción: precio', color: '#dc2626', category: 'objeción' },
  { name: 'Listo para comprar', color: '#E52228', category: 'intención' },
  { name: 'Anuncio Meta', color: '#3b82f6', category: 'origen' },
];

@Injectable()
export class AccountBootstrapService {
  constructor(private readonly prisma: PrismaService) {}

  bootstrap(accountId: string) {
    return bootstrapAccountDefaults(this.prisma, accountId);
  }
}

/** Crea embudo, etiquetas, agente, respuestas rápidas y plantillas por defecto. */
export async function bootstrapAccountDefaults(prisma: PrismaClient, accountId: string) {
  await prisma.$transaction((tx) => createAccountDefaults(tx, accountId));
}

/** Lo mismo, dentro de una transacción que ya está abierta. */
export async function createAccountDefaults(tx: Prisma.TransactionClient, accountId: string) {
      const pipeline = await tx.pipeline.create({ data: { accountId, name: 'Ventas', isDefault: true } });
      await tx.stage.createMany({
        data: DEFAULT_STAGES.map((s, position) => ({ ...s, accountId, pipelineId: pipeline.id, position })),
      });
      await tx.lostReason.createMany({ data: DEFAULT_LOST_REASONS.map((label) => ({ accountId, label })) });
      await tx.tag.createMany({ data: DEFAULT_TAGS.map((t) => ({ ...t, accountId })) });
      await tx.tag.createMany({ data: SYSTEM_TAGS.map((t) => ({ name: t.name, color: t.color, systemKey: t.key, category: SYSTEM_TAG_CATEGORY, accountId })) });
      await tx.aiAgentConfig.create({
        data: {
          accountId,
          // La cuenta nace en entrenamiento: la IA propone y una persona revisa antes de que nada llegue al cliente.
          trainingMode: true,
          instructions:
            'Eres el asistente de ventas de la empresa. Responde con amabilidad y brevedad, solo sobre el negocio. ' +
            'Averigua qué necesita la persona, precalifica con los criterios y pasa a un asesor cuando esté lista para comprar o lo pida.',
          qualificationCriteria: [
            { key: 'necesidad', question: '¿Qué producto o servicio buscas?' },
            { key: 'ciudad', question: '¿En qué ciudad estás?' },
            { key: 'presupuesto', question: '¿Tienes un presupuesto aproximado?' },
            { key: 'plazo', question: '¿Para cuándo lo necesitas?' },
          ],
        },
      });
      await tx.quickReply.createMany({
        data: [
          { accountId, shortcut: 'saludo', content: '¡Hola {{nombre}}! Gracias por escribirnos. ¿En qué te podemos ayudar?' },
          { accountId, shortcut: 'horario', content: 'Nuestro horario es de lunes a viernes de 8:00 a. m. a 6:00 p. m.' },
          { accountId, shortcut: 'gracias', content: '¡Gracias a ti, {{nombre}}! Quedamos atentos.' },
        ],
      });
      await tx.messageTemplate.createMany({
        data: [
          { accountId, name: 'seguimiento_general', category: 'UTILITY', body: 'Hola {{1}}, te escribimos para dar seguimiento a tu solicitud. ¿Seguimos?' },
          { accountId, name: 'reactivacion', category: 'MARKETING', body: 'Hola {{1}}, tenemos novedades que te pueden interesar. ¿Te cuento?' },
        ],
      });
}
