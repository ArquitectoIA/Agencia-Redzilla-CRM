import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import type { MessageTemplate, Prisma, TemplateCategory, TemplateStatus } from '../../generated/prisma/client.js';
import type { RemoteTemplate } from '../channels/channel-adapter.js';
import { ChannelsService } from '../channels/channels.service.js';
import { missingSlots, parseTemplate, renderTemplate, sendComponents, type TemplateStructure } from '../channels/template-structure.js';

export type PreparedTemplate =
  | { ok: true; name: string; language: string; body: string; buttons: string[]; components: unknown[] | undefined }
  | { ok: false; reason: string };

export interface SyncResult {
  wabaId: string | null;
  channels: string[];
  ok: boolean;
  count?: number;
  error?: string;
}

const KNOWN_STATUS = new Set<string>(['APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'DISABLED']);
const GONE = new Set(['DELETED', 'ARCHIVED', 'PENDING_DELETION']);
const CATEGORIES = new Set<string>(['MARKETING', 'UTILITY', 'AUTHENTICATION']);

const withStructure = (t: MessageTemplate) => ({ ...t, structure: parseTemplate(t) });
export type TemplateView = MessageTemplate & { structure: TemplateStructure };

/** Plantillas de la empresa: se copian de Meta cuando un administrador actualiza y se envían desde aquí. */
@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: ChannelsService,
  ) {}

  async list() {
    const { accountId } = TenantContext.current();
    const [templates, accounts] = await Promise.all([
      this.prisma.messageTemplate.findMany({ where: { accountId }, orderBy: [{ name: 'asc' }, { language: 'asc' }] }),
      this.channels.whatsappAccounts(accountId),
    ]);
    const names = new Map(accounts.map((a) => [a.wabaId ?? '', a.channels.map((c) => c.name)]));
    return templates.map((t) => ({ ...withStructure(t), channels: t.wabaId ? (names.get(t.wabaId) ?? []) : [] }));
  }

  /** Cada cuenta de WhatsApp se actualiza por separado: la que falla conserva su lista. */
  async sync(): Promise<{ accounts: SyncResult[] }> {
    const { accountId } = TenantContext.current();
    const accounts = await this.channels.whatsappAccounts(accountId);
    const results: SyncResult[] = [];
    for (const { wabaId, channels } of accounts) {
      const base = { wabaId, channels: channels.map((c) => c.name) };
      if (!wabaId) {
        results.push({ ...base, ok: false, error: 'No tiene guardado el identificador de la cuenta de WhatsApp (WABA) o sus credenciales no se pueden leer.' });
        continue;
      }
      let remote: RemoteTemplate[] | undefined;
      let error = '';
      for (const channel of channels) {
        try {
          remote = await this.channels.fetchTemplates(channel);
          break;
        } catch (e) {
          error = (e as Error).message;
        }
      }
      if (!remote) results.push({ ...base, ok: false, error });
      else results.push({ ...base, ok: true, count: await this.replace(accountId, wabaId, remote) });
    }
    // Plantillas de cuentas que ya ningún número usa. Si alguna cuenta no se pudo identificar, no se borra nada.
    if (accounts.length && accounts.every((a) => a.wabaId)) {
      await this.prisma.messageTemplate.deleteMany({ where: { accountId, wabaId: { notIn: ['', ...accounts.map((a) => a.wabaId!)] } } });
    }
    return { accounts: results };
  }

  private async replace(accountId: string, wabaId: string, remote: RemoteTemplate[]) {
    const kept: string[] = [];
    for (const t of remote.filter((r) => !GONE.has(r.status))) {
      const data = {
        category: (CATEGORIES.has(t.category) ? t.category : 'UTILITY') as TemplateCategory,
        status: (KNOWN_STATUS.has(t.status) ? t.status : 'OTHER') as TemplateStatus,
        body: (t.components as { type?: string; text?: string }[]).find((c) => c.type?.toUpperCase() === 'BODY')?.text ?? '',
        components: t.components as Prisma.InputJsonValue,
        parameterFormat: t.parameterFormat,
      };
      const saved = await this.prisma.messageTemplate.upsert({
        where: { accountId_wabaId_name_language: { accountId, wabaId, name: t.name, language: t.language } },
        create: { accountId, wabaId, name: t.name, language: t.language, ...data },
        update: data,
      });
      kept.push(saved.id);
    }
    await this.prisma.messageTemplate.deleteMany({ where: { accountId, wabaId, id: { notIn: kept } } });
    return kept.length;
  }

  /** La cuenta de WhatsApp cuyas plantillas puede usar un canal (`null`: ninguna). */
  private async wabaOf(accountId: string, channelId: string): Promise<string | null> {
    const channel = await this.channels.findById(accountId, channelId);
    if (!channel) return null;
    const scope = this.channels.templateScope(channel);
    return scope.kind === 'waba' ? scope.wabaId : scope.kind === 'local' ? '' : null;
  }

  /** Las que se pueden enviar por un canal: de su cuenta, aprobadas y admitidas. */
  async sendable(accountId: string, channelId: string): Promise<TemplateView[]> {
    const wabaId = await this.wabaOf(accountId, channelId);
    if (wabaId === null) return [];
    const templates = await this.prisma.messageTemplate.findMany({ where: { accountId, wabaId, status: 'APPROVED' }, orderBy: [{ name: 'asc' }, { language: 'asc' }] });
    return templates.map(withStructure).filter((t) => !t.structure.unsupported);
  }

  /** Comprueba que la plantilla se puede enviar por ese canal y arma lo que recibe Meta y lo que queda en el chat. */
  async prepare(
    accountId: string,
    channelId: string,
    ref: { id: string } | { name: string; language?: string },
    valuesFor: (structure: TemplateStructure) => Record<string, string | undefined>,
  ): Promise<PreparedTemplate> {
    const wabaId = await this.wabaOf(accountId, channelId);
    const missing = { ok: false as const, reason: 'La plantilla no existe en la cuenta de WhatsApp de este número' };
    if (wabaId === null) return missing;
    let template: MessageTemplate | null;
    if ('id' in ref) {
      template = await this.prisma.messageTemplate.findFirst({ where: { accountId, wabaId, id: ref.id } });
    } else {
      let matches = (await this.prisma.messageTemplate.findMany({ where: { accountId, wabaId } })).filter((t) => t.name === ref.name && (!ref.language || t.language === ref.language));
      if (matches.length > 1) {
        // Solo hay que elegir entre los idiomas que de verdad se pueden enviar.
        const usable = matches.filter((t) => t.status === 'APPROVED' && !parseTemplate(t).unsupported);
        if (usable.length) matches = usable;
      }
      if (matches.length > 1) return { ok: false, reason: 'La plantilla existe en varios idiomas: hay que elegir uno' };
      template = matches[0] ?? null;
    }
    if (!template) return missing;
    if (template.status !== 'APPROVED') return { ok: false, reason: 'La plantilla no está aprobada por Meta' };
    const structure = parseTemplate(template);
    if (structure.unsupported) return { ok: false, reason: `Plantilla aún no disponible: ${structure.unsupported}` };
    const values = valuesFor(structure);
    if (missingSlots(structure, values).length) return { ok: false, reason: 'Faltan datos por completar en la plantilla' };
    return {
      ok: true,
      name: template.name,
      language: template.language,
      body: renderTemplate(structure, values),
      // Meta los pone solo (son fijos); se guardan para que el chat muestre lo mismo que ve el cliente.
      buttons: structure.buttons,
      components: sendComponents(structure, values, template.parameterFormat),
    };
  }
}
