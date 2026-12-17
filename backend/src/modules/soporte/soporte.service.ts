import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import type { VideoInput, VideoPatchInput } from './soporte.schemas.js';

const CLAVE_NUMERO = 'soporte.whatsapp';

/**
 * Soporte dedicado (A7, módulo M15): el grupo de WhatsApp de cada cuenta, el número de asistencia y los videos de «Aprende».
 * Lo que es de la plataforma (número, videos) no lleva cuenta; el grupo es de una sola cuenta y solo se entrega a ella.
 */
@Injectable()
export class SoporteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenancy: TenancyService,
    private readonly audit: AuditService,
  ) {}

  /** Primer pago de una cuenta: nace su pendiente «Crear grupo de soporte». Repetirlo no hace nada (el aviso de Bold puede llegar dos veces). */
  async registrarPrimerPago(accountId: string): Promise<{ nuevo: boolean; cuenta: string }> {
    const { count } = await this.prisma.supportGroup.createMany({ data: [{ accountId }], skipDuplicates: true });
    const [c] = await this.tenancy.nombresDe([accountId]);
    return { nuevo: count > 0, cuenta: c?.name ?? 'una cuenta' };
  }

  /** Grupos de todas las cuentas para el equipo: los pendientes primero y el más antiguo arriba. */
  async grupos(filtro: 'pendientes' | 'todos') {
    const filas = await this.prisma.supportGroup.findMany({
      where: filtro === 'pendientes' ? { status: 'PENDING' } : undefined,
      orderBy: [{ status: 'desc' }, { pendingAt: 'asc' }],
    });
    const cuentas = new Map((await this.tenancy.nombresDe(filas.map((f) => f.accountId))).map((c) => [c.id, c]));
    return filas.map((f) => ({
      accountId: f.accountId,
      cuenta: cuentas.get(f.accountId)?.name ?? 'Cuenta',
      plan: cuentas.get(f.accountId)?.plan ?? '',
      estado: f.status as 'PENDING' | 'CREATED',
      url: f.url,
      pendienteDesde: f.pendingAt,
      creadoEl: f.createdAt,
    }));
  }

  /** Guarda el enlace del grupo y lo marca como creado (también sirve para corregir un enlace). */
  async guardarEnlace(accountId: string, url: string, userId: string) {
    if (!(await this.tenancy.existe(accountId))) throw new NotFoundException('Esa cuenta no existe');
    const ahora = new Date();
    await this.prisma.supportGroup.upsert({
      where: { accountId },
      create: { accountId, status: 'CREATED', url, createdAt: ahora, createdById: userId },
      update: { status: 'CREATED', url, createdAt: ahora, createdById: userId },
    });
    await this.audit.logPlatform(userId, 'support.group_created', 'SupportGroup', accountId, accountId);
    return { accountId, estado: 'CREATED' as const, url };
  }

  /** Enlace del grupo de cada cuenta pedida, solo de los grupos ya creados. */
  async enlacesDe(accountIds: string[]): Promise<Map<string, string>> {
    if (accountIds.length === 0) return new Map();
    const filas = await this.prisma.supportGroup.findMany({ where: { accountId: { in: accountIds }, status: 'CREATED' } });
    return new Map(filas.flatMap((f) => (f.url ? [[f.accountId, f.url] as const] : [])));
  }

  /** Número de asistencia guardado en el panel (solo dígitos), o null si no hay y se usa el del servidor. */
  async numeroAsistencia(): Promise<string | null> {
    const fila = await this.prisma.platformSetting.findUnique({ where: { key: CLAVE_NUMERO } });
    return fila?.value || null;
  }

  async guardarNumero(numero: string, userId: string) {
    if (numero === '') {
      await this.prisma.platformSetting.deleteMany({ where: { key: CLAVE_NUMERO } });
    } else {
      const updatedById = userId;
      await this.prisma.platformSetting.upsert({ where: { key: CLAVE_NUMERO }, create: { key: CLAVE_NUMERO, value: numero, updatedById }, update: { value: numero, updatedById } });
    }
    await this.audit.logPlatform(userId, 'support.number_changed', 'PlatformSetting', CLAVE_NUMERO);
    return { numero: numero || null };
  }

  /** Lo que ve una cuenta en «Aprende»: id, título, tema y enlace, en el orden del equipo. */
  async videos() {
    const filas = await this.prisma.trainingVideo.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
    return filas.map((v) => ({ id: v.id, titulo: v.titulo, tema: v.tema, url: v.url }));
  }

  async crearVideo(input: VideoInput, userId: string) {
    const { _max } = await this.prisma.trainingVideo.aggregate({ _max: { position: true } });
    const v = await this.prisma.trainingVideo.create({ data: { ...input, position: (_max.position ?? -1) + 1 } });
    await this.audit.logPlatform(userId, 'support.video_created', 'TrainingVideo', v.id);
    return { id: v.id, titulo: v.titulo, tema: v.tema, url: v.url };
  }

  async editarVideo(id: string, input: VideoPatchInput, userId: string) {
    const v = await this.prisma.trainingVideo.update({ where: { id }, data: input }).catch(noExiste);
    await this.audit.logPlatform(userId, 'support.video_updated', 'TrainingVideo', id);
    return { id: v.id, titulo: v.titulo, tema: v.tema, url: v.url };
  }

  async borrarVideo(id: string, userId: string) {
    await this.prisma.trainingVideo.delete({ where: { id } }).catch(noExiste);
    await this.audit.logPlatform(userId, 'support.video_deleted', 'TrainingVideo', id);
    return { id };
  }

  /** Reordena: el video que está primero en `ids` queda arriba. Los que no se nombran quedan al final, en su orden de antes. */
  async ordenarVideos(ids: string[]) {
    if (new Set(ids).size !== ids.length) throw new BadRequestException('La lista trae un video repetido');
    const actuales = await this.videos();
    const existentes = new Set(actuales.map((v) => v.id));
    if (ids.some((id) => !existentes.has(id))) throw new NotFoundException('Uno de los videos ya no existe. Recarga la lista.');
    const orden = [...ids, ...actuales.map((v) => v.id).filter((id) => !ids.includes(id))];
    await this.prisma.$transaction(orden.map((id, position) => this.prisma.trainingVideo.update({ where: { id }, data: { position } })));
    return this.videos();
  }
}

function noExiste(e: unknown): never {
  if ((e as { code?: string }).code === 'P2025') throw new NotFoundException('Ese video no existe');
  throw e;
}
