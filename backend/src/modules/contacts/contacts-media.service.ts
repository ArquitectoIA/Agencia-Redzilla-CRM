import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

export type MediaKind = 'image' | 'video' | 'audio' | 'document' | 'link';

export interface PersonMediaItem {
  /** Para abrir un archivo: `GET /conversations/:conversationId/messages/:messageId/media`. Los enlaces traen su `url`. */
  id: string;
  kind: MediaKind;
  conversationId: string;
  messageId: string;
  at: Date;
  /** `IN`: lo envió el cliente · `OUT`: lo envió el equipo o la IA */
  direction: 'IN' | 'OUT';
  channelName: string;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  /** Solo enlaces */
  url: string | null;
}

const KIND: Record<string, MediaKind> = { IMAGE: 'image', VIDEO: 'video', AUDIO: 'audio', DOCUMENT: 'document' };
/** Mensajes que se revisan por persona (los más recientes). */
const MAX_MESSAGES = 600;
const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;

/** Enlaces dentro de un texto, sin repetir y sin la puntuación del final de la frase. */
export function extractLinks(text: string | null | undefined): string[] {
  if (!text) return [];
  const found = (text.match(URL_RE) ?? []).map((u) => u.replace(/[.,;:!?]+$/, '')).filter((u) => u.length <= 500);
  return [...new Set(found)];
}

/**
 * «Medios y archivos» de la hoja de vida: todo lo que se ha compartido con una persona en sus conversaciones (imágenes, videos,
 * audios, documentos y enlaces), del más reciente al más antiguo, para filtrarlo por tipo en pantalla.
 */
@Injectable()
export class ContactsMediaService {
  constructor(private readonly prisma: PrismaService) {}

  async forPerson(personId: string): Promise<{ items: PersonMediaItem[]; counts: Record<MediaKind, number>; truncated: boolean }> {
    const { accountId } = TenantContext.current();
    const messages = await this.prisma.message.findMany({
      where: {
        accountId,
        conversation: { personId },
        OR: [{ attachment: { is: { status: { not: 'UNAVAILABLE' } } } }, { body: { contains: 'http' } }],
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_MESSAGES,
      select: {
        id: true,
        conversationId: true,
        direction: true,
        body: true,
        createdAt: true,
        conversation: { select: { channel: { select: { name: true } } } },
        attachment: { select: { kind: true, mimeType: true, fileName: true, sizeBytes: true, status: true } },
      },
    });

    const items: PersonMediaItem[] = [];
    for (const m of messages) {
      const base = { conversationId: m.conversationId, messageId: m.id, at: m.createdAt, direction: m.direction === 'INBOUND' ? ('IN' as const) : ('OUT' as const), channelName: m.conversation.channel.name };
      if (m.attachment && KIND[m.attachment.kind]) {
        items.push({ ...base, id: m.id, kind: KIND[m.attachment.kind], fileName: m.attachment.fileName, mimeType: m.attachment.mimeType, sizeBytes: m.attachment.sizeBytes, url: null });
      }
      extractLinks(m.body).forEach((url, i) => items.push({ ...base, id: `${m.id}:${i}`, kind: 'link', fileName: null, mimeType: null, sizeBytes: null, url }));
    }
    const counts: Record<MediaKind, number> = { image: 0, video: 0, audio: 0, document: 0, link: 0 };
    for (const i of items) counts[i.kind]++;
    return { items, counts, truncated: messages.length === MAX_MESSAGES };
  }
}
