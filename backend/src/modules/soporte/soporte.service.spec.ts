import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { SoporteService } from './soporte.service.js';

type Grupo = { accountId: string; status: string; url: string | null; pendingAt: Date; createdAt: Date | null; createdById: string | null };
type Video = { id: string; titulo: string; tema: string; url: string; position: number; createdAt: Date };

function build(opts: { grupos?: Grupo[]; cuentas?: Record<string, { name: string; plan: string }>; videos?: Video[]; ajustes?: Record<string, string> } = {}) {
  const grupos = [...(opts.grupos ?? [])];
  const videos = [...(opts.videos ?? [])];
  const ajustes = { ...opts.ajustes };
  const cuentas = opts.cuentas ?? { a1: { name: 'Sonrisa', plan: 'Básico' }, a2: { name: 'Otra', plan: 'Básico' } };
  let n = 0;
  const prisma = {
    supportGroup: {
      createMany: vi.fn(async ({ data }: { data: { accountId: string }[] }) => {
        let count = 0;
        for (const d of data) if (!grupos.some((g) => g.accountId === d.accountId)) { grupos.push({ accountId: d.accountId, status: 'PENDING', url: null, pendingAt: new Date(), createdAt: null, createdById: null }); count++; }
        return { count };
      }),
      findMany: vi.fn(async ({ where }: { where?: { status?: string; accountId?: { in: string[] } } } = {}) =>
        grupos.filter((g) => (!where?.status || g.status === where.status) && (!where?.accountId || where.accountId.in.includes(g.accountId))),
      ),
      findUnique: vi.fn(async ({ where }: { where: { accountId: string } }) => grupos.find((g) => g.accountId === where.accountId) ?? null),
      upsert: vi.fn(async ({ where, create, update }: { where: { accountId: string }; create: Grupo; update: Partial<Grupo> }) => {
        const g = grupos.find((x) => x.accountId === where.accountId);
        if (g) Object.assign(g, update);
        else grupos.push({ ...create, pendingAt: new Date() });
      }),
    },
    platformSetting: {
      findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (ajustes[where.key] !== undefined ? { key: where.key, value: ajustes[where.key] } : null)),
      upsert: vi.fn(async ({ where, create }: { where: { key: string }; create: { value: string } }) => { ajustes[where.key] = create.value; }),
      deleteMany: vi.fn(async ({ where }: { where: { key: string } }) => { delete ajustes[where.key]; }),
    },
    trainingVideo: {
      findMany: vi.fn(async () => [...videos].sort((a, b) => a.position - b.position)),
      aggregate: vi.fn(async () => ({ _max: { position: videos.length ? Math.max(...videos.map((v) => v.position)) : null } })),
      create: vi.fn(async ({ data }: { data: Omit<Video, 'id' | 'createdAt'> }) => { const v = { ...data, id: `v${++n}`, createdAt: new Date() }; videos.push(v); return v; }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<Video> }) => { const v = videos.find((x) => x.id === where.id); if (!v) throw Object.assign(new Error('x'), { code: 'P2025' }); Object.assign(v, data); return v; }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => { const i = videos.findIndex((x) => x.id === where.id); if (i < 0) throw Object.assign(new Error('x'), { code: 'P2025' }); videos.splice(i, 1); }),
    },
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  const tenancy = {
    nombresDe: vi.fn(async (ids: string[]) => ids.filter((i) => cuentas[i]).map((i) => ({ id: i, ...cuentas[i]! }))),
    existe: vi.fn(async (id: string) => Boolean(cuentas[id])),
  };
  const audit = { logPlatform: vi.fn(async () => undefined) };
  const service = new SoporteService(prisma as never, tenancy as never, audit as never);
  const comoEquipo = <T>(fn: () => T) => fn();
  return { service, grupos, videos, ajustes, audit, comoEquipo };
}

describe('SoporteService · grupo de soporte (A7)', () => {
  it('el primer pago crea el pendiente y avisa que es nuevo', async () => {
    const { service, grupos } = build();
    expect(await service.registrarPrimerPago('a1')).toEqual({ nuevo: true, cuenta: 'Sonrisa' });
    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({ accountId: 'a1', status: 'PENDING', url: null });
  });

  it('repetir el aviso del primer pago no crea otro ni toca uno ya creado', async () => {
    const { service, grupos } = build({ grupos: [{ accountId: 'a1', status: 'CREATED', url: 'https://chat.whatsapp.com/abc', pendingAt: new Date(), createdAt: new Date(), createdById: 'x' }] });
    expect((await service.registrarPrimerPago('a1')).nuevo).toBe(false);
    expect(grupos).toHaveLength(1);
    expect(grupos[0]!.status).toBe('CREATED');
  });

  it('lista los pendientes con el nombre de la cuenta, sin los ya creados', async () => {
    const { service } = build({
      grupos: [
        { accountId: 'a1', status: 'PENDING', url: null, pendingAt: new Date(), createdAt: null, createdById: null },
        { accountId: 'a2', status: 'CREATED', url: 'https://chat.whatsapp.com/z', pendingAt: new Date(), createdAt: new Date(), createdById: 'x' },
      ],
    });
    const r = await service.grupos('pendientes');
    expect(r.map((g) => g.accountId)).toEqual(['a1']);
    expect(r[0]).toMatchObject({ cuenta: 'Sonrisa', estado: 'PENDING' });
    expect((await service.grupos('todos')).map((g) => g.accountId).sort()).toEqual(['a1', 'a2']);
  });

  it('guardar el enlace marca el grupo como creado, anota quién y deja auditoría', async () => {
    const { service, grupos, audit, comoEquipo } = build();
    await service.registrarPrimerPago('a1');
    await comoEquipo(() => service.guardarEnlace('a1', 'https://chat.whatsapp.com/ABC123', 'admin1'));
    expect(grupos[0]).toMatchObject({ status: 'CREATED', url: 'https://chat.whatsapp.com/ABC123', createdById: 'admin1' });
    expect(audit.logPlatform).toHaveBeenCalledWith('admin1', 'support.group_created', 'SupportGroup', 'a1', 'a1');
  });

  it('no guarda enlace de una cuenta que no existe', async () => {
    const { service, comoEquipo } = build();
    await expect(comoEquipo(() => service.guardarEnlace('nada', 'https://chat.whatsapp.com/x', 'admin1'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('cada cuenta recibe solo su propio enlace, y solo si el grupo ya está creado', async () => {
    const { service } = build({
      grupos: [
        { accountId: 'a1', status: 'CREATED', url: 'https://chat.whatsapp.com/uno', pendingAt: new Date(), createdAt: new Date(), createdById: 'x' },
        { accountId: 'a2', status: 'PENDING', url: null, pendingAt: new Date(), createdAt: null, createdById: null },
      ],
    });
    const m = await service.enlacesDe(['a1', 'a2', 'a3']);
    expect(m.get('a1')).toBe('https://chat.whatsapp.com/uno');
    expect(m.has('a2')).toBe(false);
    expect(m.has('a3')).toBe(false);
  });
});

describe('SoporteService · número de asistencia (A7)', () => {
  it('sin ajuste devuelve null', async () => {
    expect(await build().service.numeroAsistencia()).toBeNull();
  });

  it('se guarda solo con dígitos y se lee igual; vacío lo quita', async () => {
    const { service, ajustes, comoEquipo } = build();
    await comoEquipo(() => service.guardarNumero('573001112233', 'admin1'));
    expect(ajustes['soporte.whatsapp']).toBe('573001112233');
    expect(await service.numeroAsistencia()).toBe('573001112233');
    await comoEquipo(() => service.guardarNumero('', 'admin1'));
    expect(await service.numeroAsistencia()).toBeNull();
  });
});

describe('SoporteService · videos de capacitación (A7)', () => {
  it('crea al final de la lista y los devuelve en orden con id, título, tema y enlace', async () => {
    const { service, comoEquipo } = build();
    await comoEquipo(() => service.crearVideo({ titulo: 'Conectar', tema: 'Primeros pasos', url: 'https://youtu.be/a' }, 'admin1'));
    await comoEquipo(() => service.crearVideo({ titulo: 'Embudo', tema: 'Ventas', url: 'https://youtu.be/b' }, 'admin1'));
    const r = await service.videos();
    expect(r.map((v) => v.titulo)).toEqual(['Conectar', 'Embudo']);
    expect(Object.keys(r[0]!).sort()).toEqual(['id', 'tema', 'titulo', 'url']);
  });

  it('edita y borra; uno que no existe da 404', async () => {
    const { service, comoEquipo } = build();
    const v = await comoEquipo(() => service.crearVideo({ titulo: 'A', tema: 'T', url: 'https://x.co/a' }, 'admin1'));
    await comoEquipo(() => service.editarVideo(v.id, { titulo: 'B' }, 'admin1'));
    expect((await service.videos())[0]!.titulo).toBe('B');
    await comoEquipo(() => service.borrarVideo(v.id, 'admin1'));
    expect(await service.videos()).toEqual([]);
    await expect(comoEquipo(() => service.borrarVideo(v.id, 'admin1'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(comoEquipo(() => service.editarVideo('zz', { titulo: 'x' }, 'admin1'))).rejects.toBeInstanceOf(NotFoundException);
  });
});
