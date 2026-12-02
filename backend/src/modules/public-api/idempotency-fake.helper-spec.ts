/**
 * Base simulada de las llaves de idempotencia, para las pruebas. No se despliega (el build excluye `*spec.ts`)
 * ni la toma Vitest como prueba (solo ejecuta `*.spec.ts`).
 */
export interface FakeIdempotencyRow {
  id: string;
  accountId: string;
  apiKeyId: string;
  key: string;
  requestHash: string;
  state: 'IN_PROGRESS' | 'COMPLETED';
  responseStatus: number | null;
  responseBody: unknown;
  expiresAt: Date;
  createdAt: Date;
}

type Where = {
  id?: string;
  state?: string;
  createdAt?: { lt?: Date };
  expiresAt?: { lt?: Date; lte?: Date };
};

export function fakeIdempotencyPrisma() {
  const rows: FakeIdempotencyRow[] = [];
  let seq = 0;
  const matches = (row: FakeIdempotencyRow, where: Where) =>
    (where.id === undefined || row.id === where.id) &&
    (where.state === undefined || row.state === where.state) &&
    (where.createdAt?.lt === undefined || row.createdAt < where.createdAt.lt) &&
    (where.expiresAt?.lt === undefined || row.expiresAt < where.expiresAt.lt) &&
    (where.expiresAt?.lte === undefined || row.expiresAt <= where.expiresAt.lte);

  const prisma = {
    apiIdempotencyKey: {
      create: vi.fn(async ({ data }: { data: Partial<FakeIdempotencyRow> & Pick<FakeIdempotencyRow, 'apiKeyId' | 'key'> }) => {
        if (rows.some((r) => r.apiKeyId === data.apiKeyId && r.key === data.key)) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const row = { id: `i${++seq}`, state: 'IN_PROGRESS', responseStatus: null, responseBody: null, createdAt: new Date(), ...data } as FakeIdempotencyRow;
        rows.push(row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: { where: { apiKeyId_key: { apiKeyId: string; key: string } } }) => {
        const { apiKeyId, key } = where.apiKeyId_key;
        return rows.find((r) => r.apiKeyId === apiKeyId && r.key === key) ?? null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeIdempotencyRow> }) => {
        const row = rows.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: { where: Where }) => {
        const doomed = rows.filter((r) => matches(r, where));
        for (const row of doomed) rows.splice(rows.indexOf(row), 1);
        return { count: doomed.length };
      }),
    },
  };
  return { prisma, rows };
}
