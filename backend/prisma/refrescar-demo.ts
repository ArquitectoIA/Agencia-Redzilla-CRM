/**
 * Refresca la hora del último mensaje recibido de los chats de demostración, sin borrar nada.
 *
 *   pnpm db:refrescar-demo
 *
 * Los datos de demo guardan «el cliente escribió hace N minutos» al sembrar. Pasadas 24 h, los chats de WhatsApp pierden su ventana
 * y no dejan escribir. Este comando mueve hacia adelante todas esas horas por igual (las edades relativas se conservan: lo que ya
 * estaba cerrado sigue cerrado) hasta que el más reciente vuelva a tener la edad de recién sembrado. Se puede correr las veces que
 * haga falta: si ya está al día, no hace nada.
 *
 * Solo toca los chats que creó la siembra (los creados después, por uso o por pruebas, ni cuentan ni se mueven) y mueve junto con
 * ellos la hora en que alguien los archivó, para que un chat archivado no reaparezca en la bandeja.
 * Solo para desarrollo y pruebas: no corre en producción ni contra una base que no sea de esta máquina.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { desplazamientoDeDemo } from '../src/common/refrescar-demo.js';

const CUENTAS_DE_DEMO = ['redzilla-demo', 'clinica-sonrisa'];
/** Los chats de la siembra se crean en los segundos siguientes a la cuenta: con este margen se distinguen de los que llegan después. */
const MARGEN_DE_SIEMBRA_MS = 10 * 60_000;
const ANFITRIONES_LOCALES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** La dirección de la base sin usuario ni clave, para decir contra cuál se corre. */
function descripcionDeLaBase(url: URL): string {
  return `${url.protocol}//${url.host}${url.pathname}`;
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('db:refrescar-demo es solo para desarrollo y pruebas: no corre en producción.');
  }
  const bruta = process.env.DATABASE_URL;
  if (!bruta) throw new Error('Falta DATABASE_URL.');
  const url = new URL(bruta);
  console.log(`Base: ${descripcionDeLaBase(url)}`);
  if (!ANFITRIONES_LOCALES.has(url.hostname) && process.env.REFRESCAR_DEMO_REMOTO !== '1') {
    throw new Error(`La base está en ${url.hostname}, que no es esta máquina: no se toca. Si de verdad es una base de pruebas remota, corre con REFRESCAR_DEMO_REMOTO=1.`);
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: bruta }) });
  try {
    const cuentas = await prisma.account.findMany({ where: { slug: { in: CUENTAS_DE_DEMO } }, select: { id: true, createdAt: true } });
    if (cuentas.length === 0) {
      console.log('No hay datos de demo en esta base: nada que refrescar. (Siembra con pnpm db:seed.)');
      return;
    }
    const sembrados = await prisma.conversation.findMany({
      where: { lastInboundAt: { not: null }, OR: cuentas.map((c) => ({ accountId: c.id, createdAt: { lte: new Date(c.createdAt.getTime() + MARGEN_DE_SIEMBRA_MS) } })) },
      select: { id: true, lastInboundAt: true },
    });
    const masReciente = sembrados.reduce<Date | null>((max, c) => (c.lastInboundAt && (!max || c.lastInboundAt > max) ? c.lastInboundAt : max), null);
    const mover = desplazamientoDeDemo(masReciente, new Date());
    if (mover === 0) {
      console.log('Los datos de demo ya están al día: no se movió nada.');
      return;
    }
    const ids = sembrados.map((c) => c.id);
    const [chats, archivados] = await prisma.$transaction([
      prisma.$executeRaw`UPDATE "Conversation" SET "lastInboundAt" = "lastInboundAt" + (${mover}::double precision * interval '1 millisecond') WHERE "id" = ANY(${ids}) AND "lastInboundAt" IS NOT NULL`,
      prisma.$executeRaw`UPDATE "ConversationUserState" SET "archivedAt" = "archivedAt" + (${mover}::double precision * interval '1 millisecond') WHERE "conversationId" = ANY(${ids}) AND "archivedAt" IS NOT NULL`,
    ]);
    const horas = (mover / 3_600_000).toFixed(1);
    console.log(`Listo: ${chats} chats movidos ${horas} h hacia adelante${archivados > 0 ? ` (y la hora de archivado de ${archivados})` : ''}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
