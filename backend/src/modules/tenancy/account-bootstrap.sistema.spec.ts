import { bootstrapAccountDefaults } from './account-bootstrap.service.js';
import { SYSTEM_TAGS } from '../tags/system-tags.js';

/** Una cuenta nueva nace con las cinco etiquetas del sistema, además de las que ya traía por defecto. */
function prismaDePrueba() {
  const llamadas: { modelo: string; metodo: string; args: any }[] = [];
  // Cualquier modelo y método responde algo: solo interesa lo que se le pide a `tag.createMany`.
  const tx = new Proxy(
    {},
    {
      get: (_o, modelo: string) =>
        new Proxy(
          {},
          {
            get: (_m, metodo: string) =>
              vi.fn(async (args: unknown) => {
                llamadas.push({ modelo, metodo, args });
                return { id: `${modelo}-id` };
              }),
          },
        ),
    },
  );
  const prisma = { $transaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx) };
  return { prisma, llamadas };
}

describe('Alta de cuenta: etiquetas del sistema', () => {
  it('crea las cinco, con su clave, nombre, color y categoría «sistema»', async () => {
    const { prisma, llamadas } = prismaDePrueba();
    await bootstrapAccountDefaults(prisma as never, 'acc-1');
    const lotes = llamadas.filter((l) => l.modelo === 'tag' && l.metodo === 'createMany').map((l) => l.args.data as Record<string, unknown>[]);
    const delSistema = lotes.flat().filter((t) => t.systemKey);
    expect(delSistema).toEqual(
      SYSTEM_TAGS.map((t) => ({ name: t.name, color: t.color, systemKey: t.key, category: 'sistema', accountId: 'acc-1' })),
    );
  });

  it('las etiquetas por defecto de siempre no llevan clave del sistema', async () => {
    const { prisma, llamadas } = prismaDePrueba();
    await bootstrapAccountDefaults(prisma as never, 'acc-1');
    const todas = llamadas.filter((l) => l.modelo === 'tag' && l.metodo === 'createMany').flatMap((l) => l.args.data as Record<string, unknown>[]);
    const normales = todas.filter((t) => !t.systemKey);
    expect(normales.map((t) => t.name)).toContain('Interesado');
    expect(new Set(todas.map((t) => t.name)).size).toBe(todas.length);
  });
});
