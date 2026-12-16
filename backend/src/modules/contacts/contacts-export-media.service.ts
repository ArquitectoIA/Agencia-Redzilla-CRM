import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { extractLinks } from './contacts-media.service.js';
import { construirVisor, type VisorContacto, type VisorMensaje } from './contacts-export-visor.js';

/** Qué se lleva cada contacto además de sus datos: los mensajes escritos y/o los archivos del chat por tipo. */
export const exportMediaSchema = z.object({
  messages: z.boolean().optional(),
  images: z.boolean().optional(),
  videos: z.boolean().optional(),
  audios: z.boolean().optional(),
  documents: z.boolean().optional(),
  /** Los enlaces (http…) que aparecen en los mensajes, en `enlaces.txt`. */
  links: z.boolean().optional(),
});
export type ExportMediaInput = z.infer<typeof exportMediaSchema>;

export const hasMedia = (m?: ExportMediaInput) => !!m && Object.values(m).some(Boolean);

/** Topes para que un ZIP no agote la memoria del servidor: pasados, se avisa en LEEME.txt y se sigue sin lo que falta. */
export const EXPORT_MEDIA_MAX_PEOPLE = 300;
export const EXPORT_MEDIA_MAX_BYTES = 250 * 1024 * 1024;
const MAX_MESSAGES_PER_PERSON = 5000;

const KIND_FOLDER = { IMAGE: 'imagenes', VIDEO: 'videos', AUDIO: 'audios', DOCUMENT: 'documentos' } as const;
const KIND_LABEL = { IMAGE: 'Imagen', VIDEO: 'Video', AUDIO: 'Audio', DOCUMENT: 'Documento' } as const;

/** Nombre apto para carpetas y archivos de cualquier sistema. */
export function nombreSeguro(raw: string | null | undefined, vacio: string, max = 60): string {
  const limpio = (raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, max)
    .trim();
  return limpio || vacio;
}

const EXT_POR_TIPO: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/3gpp': '3gp', 'video/quicktime': 'mov',
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'audio/webm': 'webm',
  'application/pdf': 'pdf', 'text/plain': 'txt',
};

export function extensionDe(fileName: string | null, mime: string | null): string {
  const deNombre = fileName?.match(/\.([A-Za-z0-9]{1,8})$/)?.[1];
  if (deNombre) return deNombre.toLowerCase();
  return EXT_POR_TIPO[(mime ?? '').split(';')[0].trim().toLowerCase()] ?? 'bin';
}

const formatoFecha = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' });

export interface PersonaDeExportacion {
  id: string;
  name: string | null;
  phone: string;
}

/** Para contar lo que va pasando mientras se arma el zip (la pantalla de descarga lo muestra). */
export interface AvanceDelZip {
  /** Se empieza a leer el chat de un contacto (`indice`: cuántos van, contando este). */
  chat(nombre: string, mensajes: number, indice: number): void;
  /** Un archivo entró al zip. */
  archivo(nombre: string, carpeta: string): void;
}

export interface ParteDelZip {
  name: string;
  data: Buffer;
}

@Injectable()
export class ContactsExportMediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
  ) {}

  /**
   * Una carpeta por contacto con `mensajes.txt` y los archivos de los tipos elegidos.
   * Con `hoja` (los mismos encabezados y filas del Excel, fila `i` = persona `i`) agrega además el `index.html`: el visor que se abre primero.
   */
  async armar(people: PersonaDeExportacion[], media: ExportMediaInput, hoja?: { headers: string[]; rows: string[][] }, avance?: AvanceDelZip): Promise<ParteDelZip[]> {
    const { accountId } = TenantContext.current();
    const wanted = new Set<keyof typeof KIND_FOLDER>();
    if (media.images) wanted.add('IMAGE');
    if (media.videos) wanted.add('VIDEO');
    if (media.audios) wanted.add('AUDIO');
    if (media.documents) wanted.add('DOCUMENT');

    const parts: ParteDelZip[] = [];
    const avisos: string[] = [];
    const usados = new Set<string>();
    let bytes = 0;
    let cortadoPorPersonas = false;
    let cortadoPorPeso = false;
    let fallidos = 0;

    const lista = people.slice(0, EXPORT_MEDIA_MAX_PEOPLE);
    if (people.length > lista.length) cortadoPorPersonas = true;

    const visor: VisorContacto[] = [];
    for (const [indice, person] of lista.entries()) {
      const datosHoja = hoja ? hoja.headers.map((k, c) => ({ k, v: String(hoja.rows[people.indexOf(person)]?.[c] ?? '') })).filter((d) => d.v !== '') : [];
      const entrada: VisorContacto = { nombre: person.name ?? 'Sin nombre', telefono: person.phone, datos: datosHoja, mensajes: [] };
      visor.push(entrada);
      const messages = await this.prisma.message.findMany({
        where: { accountId, conversation: { personId: person.id } },
        orderBy: { createdAt: 'asc' },
        take: MAX_MESSAGES_PER_PERSON,
        select: {
          id: true,
          conversationId: true,
          direction: true,
          senderType: true,
          type: true,
          body: true,
          createdAt: true,
          conversation: { select: { channel: { select: { name: true } } } },
          attachment: { select: { kind: true, mimeType: true, fileName: true, status: true } },
        },
      });
      avance?.chat(person.name ?? 'Sin nombre', messages.length, indice + 1);
      if (!messages.length) continue;

      // Para el visor: cada mensaje con su texto (si se pidieron los mensajes) y su archivo; la ruta se completa al guardarlo en el zip.
      const paraVisor = new Map<string, VisorMensaje>();
      for (const m of messages) {
        const quien = m.type === 'NOTE' ? 'Nota interna' : m.direction === 'INBOUND' ? (person.name ?? 'Cliente') : m.senderType === 'AI' ? 'Redzy' : 'Equipo';
        const kind = m.attachment?.kind as keyof typeof KIND_FOLDER | undefined;
        paraVisor.set(m.id, {
          f: formatoFecha.format(m.createdAt),
          q: quien,
          c: m.conversation.channel.name,
          e: m.type === 'NOTE' ? 'nota' : m.direction === 'INBOUND' ? 'in' : 'out',
          t: media.messages ? (m.body ?? '') : '',
          ...(m.attachment && kind ? { a: { tipo: kind, n: m.attachment.fileName ?? KIND_LABEL[kind] } } : {}),
        });
      }

      let carpeta = `${nombreSeguro(person.name, 'Sin nombre')}-${person.phone.replace(/\D/g, '') || person.id.slice(-6)}`;
      while (usados.has(carpeta)) carpeta += `-${person.id.slice(-4)}`;
      usados.add(carpeta);

      if (media.messages) {
        const lines = messages.map((m) => {
          const quien = m.type === 'NOTE' ? 'Nota interna' : m.direction === 'INBOUND' ? (person.name ?? 'Cliente') : m.senderType === 'AI' ? 'Redzy' : 'Equipo';
          const adjunto = m.attachment ? `[${KIND_LABEL[m.attachment.kind as keyof typeof KIND_LABEL] ?? 'Archivo'}${m.attachment.fileName ? `: ${m.attachment.fileName}` : ''}] ` : '';
          return `[${formatoFecha.format(m.createdAt)}] ${quien} (${m.conversation.channel.name}): ${adjunto}${m.body ?? ''}`.trimEnd();
        });
        parts.push({ name: `${carpeta}/mensajes.txt`, data: Buffer.from(`${lines.join('\n')}\n`, 'utf8') });
      }

      if (media.links) {
        const enlaces = messages.flatMap((m) => extractLinks(m.body).map((url) => `[${formatoFecha.format(m.createdAt)}] ${m.direction === 'INBOUND' ? (person.name ?? 'Cliente') : 'Equipo'}: ${url}`));
        if (enlaces.length) parts.push({ name: `${carpeta}/enlaces.txt`, data: Buffer.from(`${[...new Set(enlaces)].join('\n')}\n`, 'utf8') });
      }

      const cerrarVisor = () => {
        entrada.mensajes = [...paraVisor.values()].filter((v) => (media.messages ? true : !!v.a?.r));
      };
      if (!wanted.size) {
        cerrarVisor();
        continue;
      }
      let n = 0;
      for (const m of messages) {
        const kind = m.attachment?.kind as keyof typeof KIND_FOLDER | undefined;
        if (!m.attachment || !kind || !wanted.has(kind) || m.attachment.status === 'UNAVAILABLE') continue;
        if (bytes >= EXPORT_MEDIA_MAX_BYTES) {
          cortadoPorPeso = true;
          break;
        }
        try {
          const file = await this.inbox.getMedia(m.conversationId, m.id, true);
          const buffer = Buffer.from(file.data);
          bytes += buffer.length;
          n += 1;
          const base = nombreSeguro((m.attachment.fileName ?? '').replace(/\.[A-Za-z0-9]{1,8}$/, ''), KIND_LABEL[kind].toLowerCase(), 40);
          const fecha = formatoFecha.format(m.createdAt).replace(/[: ]/g, '-');
          const nombreEnZip = `${carpeta}/${KIND_FOLDER[kind]}/${fecha}_${String(n).padStart(3, '0')}_${base}.${extensionDe(m.attachment.fileName, file.mimeType || m.attachment.mimeType)}`;
          parts.push({ name: nombreEnZip, data: buffer });
          avance?.archivo(nombreEnZip.slice(nombreEnZip.lastIndexOf('/') + 1), `${carpeta}/${KIND_FOLDER[kind]}`);
          const v = paraVisor.get(m.id);
          if (v?.a) v.a.r = nombreEnZip;
        } catch {
          fallidos += 1;
        }
      }
      cerrarVisor();
      if (cortadoPorPeso) break;
    }

    if (cortadoPorPersonas) avisos.push(`Solo se incluyeron los mensajes y archivos de los primeros ${EXPORT_MEDIA_MAX_PEOPLE} contactos. Filtra por etiqueta o responsable y exporta por partes para el resto.`);
    if (cortadoPorPeso) avisos.push(`Se alcanzó el tope de ${Math.round(EXPORT_MEDIA_MAX_BYTES / 1024 / 1024)} MB: faltan archivos de los últimos contactos. Exporta por partes.`);
    if (fallidos) avisos.push(`${fallidos} archivo(s) no se pudieron descargar (el canal ya no los entrega).`);
    if (hoja) parts.unshift({ name: 'index.html', data: Buffer.from(construirVisor({ generado: formatoFecha.format(new Date()), contactos: visor }), 'utf8') });
    if (avisos.length) parts.push({ name: 'LEEME.txt', data: Buffer.from(`${avisos.join('\n')}\n`, 'utf8') });
    return parts;
  }
}
