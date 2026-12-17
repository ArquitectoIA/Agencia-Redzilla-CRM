/**
 * Datos de demostración de Redzy.
 * Crea la agencia Redzilla, dos cuentas aisladas, usuarios por rol, canales simulados,
 * conversaciones, oportunidades y la tabla de precios de modelos de IA.
 *
 *   pnpm db:seed
 */
import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { bootstrapAccountDefaults } from '../src/modules/tenancy/account-bootstrap.service.js';
import { resolveSeedPassword } from '../src/common/seed-password.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
// En producción la contraseña es obligatoria y privada (SEED_PASSWORD): la de desarrollo está publicada en el repositorio.
const PASSWORD = resolveSeedPassword(process.env);
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

async function user(email: string, name: string, isPlatformAdmin = false) {
  const passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  return prisma.user.upsert({ where: { email }, create: { email, name, passwordHash, isPlatformAdmin, bienvenidaVistaAt: new Date() }, update: {} });
}

async function main() {
  const existing = await prisma.account.findUnique({ where: { slug: 'redzilla-demo' } });
  if (existing) {
    console.log('La base ya tiene datos de demo. Para reiniciar: pnpm db:reset');
    return;
  }

  // ── Precios de modelos (USD por millón de tokens, con fecha de vigencia) ──
  const effectiveFrom = new Date('2026-11-01T00:00:00Z');
  await prisma.aiModelPrice.createMany({
    data: [
      { provider: 'anthropic', model: 'claude-opus-5-5', inputPerMTok: 4, outputPerMTok: 20, cachedPerMTok: 0.2, effectiveFrom },
      { provider: 'anthropic', model: 'claude-sonnet-5-5', inputPerMTok: 2, outputPerMTok: 10, cachedPerMTok: 0.1, effectiveFrom },
      { provider: 'anthropic', model: 'claude-haiku-5-5', inputPerMTok: 0.1, outputPerMTok: 0.5, cachedPerMTok: 0.01, effectiveFrom },
      // Modelos simulados con precio ficticio para ver el informe de gasto en la demo.
      { provider: 'mock', model: 'mock-small', inputPerMTok: 1, outputPerMTok: 5, cachedPerMTok: 0.1, effectiveFrom },
      { provider: 'mock', model: 'mock-backup', inputPerMTok: 0.5, outputPerMTok: 2, cachedPerMTok: 0.05, effectiveFrom },
    ],
    skipDuplicates: true,
  });

  // ── Usuarios ──
  const operator = await user('operador@redzy.app', 'Operador Redzy', true);
  const owner = await user('daniel@redzilla.co', 'Daniel Gómez');
  const manager = await user('gerente@redzilla.co', 'Laura Martínez');
  const advisor1 = await user('asesor1@redzilla.co', 'Camilo Rojas');
  const advisor2 = await user('asesor2@redzilla.co', 'Valentina Ruiz');
  const viewer = await user('observador@redzilla.co', 'Andrés Observador');
  const otherOwner = await user('dueno@sonrisa.co', 'Dra. Paula Sonrisa');

  // ── Agencia y cuentas ──
  const agency = await prisma.agency.create({
    data: {
      name: 'Redzilla',
      slug: 'redzilla',
      branding: { primaryColor: '#E52228', productName: 'Redzy' },
      members: { create: { userId: operator.id } },
    },
  });
  const account = await prisma.account.create({
    data: {
      agencyId: agency.id,
      name: 'Redzilla Demo',
      internalTeam: true,
      slug: 'redzilla-demo',
      niche: 'Servicios de marketing',
      monthlySalesGoal: 25_000_000,
      branding: { primaryColor: '#E52228' },
    },
  });
  const otherAccount = await prisma.account.create({
    data: { agencyId: agency.id, name: 'Clínica Sonrisa', internalTeam: true, slug: 'clinica-sonrisa', niche: 'Odontología', saleLabel: 'Cotización', branding: { primaryColor: '#0ea5e9' } },
  });
  await bootstrapAccountDefaults(prisma, account.id);
  await bootstrapAccountDefaults(prisma, otherAccount.id);
  // Plantilla de ejemplo sin datos que llenar (los números de la demo son simulados).
  await prisma.messageTemplate.create({ data: { accountId: account.id, name: 'aviso_horario', category: 'UTILITY', body: 'Hola, ya estamos disponibles para atenderte. ¿Seguimos?' } });

  await prisma.membership.createMany({
    data: [
      { accountId: account.id, userId: owner.id, role: 'OWNER' },
      { accountId: account.id, userId: manager.id, role: 'MANAGER' },
      { accountId: account.id, userId: advisor1.id, role: 'ADVISOR', presence: 'ONLINE', attentionScore: 92 },
      { accountId: account.id, userId: advisor2.id, role: 'ADVISOR', presence: 'ONLINE', attentionScore: 78 },
      { accountId: account.id, userId: viewer.id, role: 'VIEWER' },
      { accountId: otherAccount.id, userId: otherOwner.id, role: 'OWNER' },
    ],
  });

  await prisma.aiAgentConfig.update({
    where: { accountId: account.id },
    data: {
      name: 'Redzy',
      tone: 'Cercano, entusiasta y profesional. Tutea. Usa emojis con moderación.',
      knowledgeBase: [
        'Redzilla es una agencia de marketing digital con IA en Colombia.',
        'Planes: Básico $200.000 COP/mes (CRM + 1 número de WhatsApp), Pro $450.000 COP/mes (3 números, agente de IA, automatizaciones), Empresa: cotización a medida.',
        'Horario de atención humana: lunes a viernes de 8:00 a. m. a 6:00 p. m.',
        'Medios de pago: llave Bre-B y enlace de Wompi (tarjeta, PSE, Nequi).',
      ].join('\n'),
      monthlyBudgetUsd: 50,
    },
  });

  // ── Canales ──
  const whatsapp = await prisma.channelConnection.create({
    data: { accountId: account.id, type: 'WHATSAPP', name: 'WhatsApp Ventas', externalId: 'sim-phone-ventas', displayIdentifier: '+57 300 000 0001', settings: { simulated: true } },
  });
  const whatsapp2 = await prisma.channelConnection.create({
    data: { accountId: account.id, type: 'WHATSAPP', name: 'WhatsApp Soporte', externalId: 'sim-phone-soporte', displayIdentifier: '+57 300 000 0002', settings: { simulated: true } },
  });
  const webchat = await prisma.channelConnection.create({
    data: { accountId: account.id, type: 'WEBCHAT', name: 'Chat web redzilla.co', externalId: 'webchat-redzilla', displayIdentifier: 'redzilla.co' },
  });
  await prisma.channelConnection.create({
    data: { accountId: otherAccount.id, type: 'WHATSAPP', name: 'WhatsApp Clínica', externalId: 'sim-phone-clinica', displayIdentifier: '+57 300 000 0099', settings: { simulated: true } },
  });

  // ── Contactos y conversaciones de ejemplo ──
  const stages = await prisma.stage.findMany({ where: { accountId: account.id }, orderBy: { position: 'asc' } });
  const stage = (name: string) => stages.find((s) => s.name === name)!;
  const pipelineId = stages[0].pipelineId;
  const tags = await prisma.tag.findMany({ where: { accountId: account.id } });
  const tag = (name: string) => tags.find((t) => t.name === name)!;

  type Sample = {
    name: string;
    phone: string;
    channelId: string;
    assigneeId: string | null;
    status: 'BOT' | 'OPEN' | 'RESOLVED';
    aiState: 'ATTENDING' | 'PAUSED' | 'HANDED_OFF';
    stageName: string;
    value: number;
    tags: string[];
    summary: string;
    referral?: { source_type: string; source_id: string; headline: string; ctwa_clid: string };
    messages: [dir: 'in' | 'out' | 'ai' | 'note', text: string, minAgo: number][];
    awaiting?: boolean;
    unread?: number;
  };

  const samples: Sample[] = [
    {
      name: 'María Fernanda López',
      phone: '3001234567',
      channelId: whatsapp.id,
      assigneeId: advisor1.id,
      status: 'OPEN',
      aiState: 'HANDED_OFF',
      stageName: 'Proceso de cierre',
      value: 450_000,
      tags: ['Listo para comprar', 'Anuncio Meta'],
      summary: 'Dueña de una tienda de ropa en Medellín. Quiere el plan Pro para 3 números. Ya dio ciudad y presupuesto. Siguiente paso: enviar enlace de pago.',
      referral: { source_type: 'ad', source_id: '120201', headline: 'Vende más por WhatsApp con IA', ctwa_clid: 'demo_clid_001' },
      messages: [
        ['in', 'Hola, vi su anuncio. ¿Cuánto cuesta el plan con IA?', 180],
        ['ai', '¡Hola! 😊 El plan Pro cuesta $450.000 COP al mes e incluye 3 números, agente de IA y automatizaciones. ¿En qué ciudad estás?', 179],
        ['in', 'En Medellín, tengo una tienda de ropa', 170],
        ['ai', '¡Genial! ¿Para cuándo te gustaría empezar?', 169],
        ['in', 'Lo quiero ya, ¿cómo pago?', 20],
        ['note', '🤝 Paso a asesor · Motivo: Listo para comprar', 19],
        ['in', '¿Sigue ahí?', 3],
      ],
      awaiting: true,
      unread: 2,
    },
    {
      name: 'Carlos Andrés Pérez',
      phone: '3109876543',
      channelId: whatsapp.id,
      assigneeId: null,
      status: 'BOT',
      aiState: 'ATTENDING',
      stageName: 'Nuevo',
      value: 0,
      tags: ['Pregunta precio'],
      summary: 'Pregunta por precios del plan básico. Aún no dice ciudad.',
      messages: [
        ['in', 'Buenas, ¿qué precio tiene el CRM?', 45],
        ['ai', '¡Hola Carlos! El plan Básico cuesta $200.000 COP al mes. ¿Me cuentas en qué ciudad estás?', 44],
      ],
    },
    {
      name: 'Laura Gómez',
      phone: '3157654321',
      channelId: whatsapp2.id,
      assigneeId: advisor2.id,
      status: 'OPEN',
      aiState: 'PAUSED',
      stageName: 'Propuesta',
      value: 1_200_000,
      tags: ['Interesado', 'Objeción: precio'],
      summary: 'Gerente de una clínica en Bogotá. Pidió cotización Empresa; le parece caro. Objeción: precio.',
      messages: [
        ['in', 'Necesito una cotización para 5 sedes', 60 * 26],
        ['out', 'Claro Laura, te envío la propuesta hoy mismo.', 60 * 25],
        ['in', 'Me pareció un poco caro, ¿hay descuento por pago anual?', 60 * 2],
      ],
      awaiting: true,
      unread: 1,
    },
    {
      name: 'Visitante web',
      phone: '3201112233',
      channelId: webchat.id,
      assigneeId: null,
      status: 'OPEN',
      aiState: 'HANDED_OFF',
      stageName: 'Calificado',
      value: 200_000,
      tags: ['Interesado'],
      summary: 'Llegó desde la web. Pide hablar con un asesor sobre el plan Básico.',
      messages: [
        ['in', 'Hola, quiero hablar con un asesor', 8],
        ['ai', 'Ya te paso con un asesor 🙌', 8],
      ],
      awaiting: true,
      unread: 1,
    },
    {
      name: 'Jorge Ramírez',
      phone: '3015556677',
      channelId: whatsapp.id,
      assigneeId: advisor1.id,
      status: 'RESOLVED',
      aiState: 'PAUSED',
      stageName: 'Ganado',
      value: 450_000,
      tags: ['Anuncio Meta'],
      summary: 'Compró el plan Pro. Pagó por Wompi.',
      messages: [
        ['in', 'Listo, ya pagué', 60 * 24 * 3],
        ['out', '¡Gracias Jorge! Bienvenido a Redzilla 🎉', 60 * 24 * 3 - 5],
      ],
    },
  ];

  for (const [i, s] of samples.entries()) {
    const person = await prisma.person.create({
      data: {
        accountId: account.id,
        name: s.name,
        ownerId: s.assigneeId,
        // Origen y estado de la demo: el chat web es «Chat web», quien llegó por anuncio es «Anuncio de Meta»; Jorge ya compró.
        source: s.referral ? 'META_AD' : s.channelId === webchat.id ? 'WEBCHAT' : 'WHATSAPP',
        status: /ganad/i.test(s.stageName) ? 'CUSTOMER' : s.channelId === webchat.id ? 'NEW' : 'INTERESTED',
        summary: s.summary,
        score: 40 + i * 10,
        city: i === 0 ? 'Medellín' : i === 2 ? 'Bogotá' : undefined,
        consentAt: daysAgo(3),
        // El chat web responde por el identificador de la visita; el visitante de la demo también lo tiene.
        identifiers: {
          create: [
            { accountId: account.id, type: 'PHONE', value: `57${s.phone}` },
            ...(s.channelId === webchat.id ? [{ accountId: account.id, type: 'VISIT_ID' as const, value: `demo_visit_${i}` }] : []),
          ],
        },
        tags: { create: s.tags.map((t) => ({ accountId: account.id, tagId: tag(t).id, source: 'AI' as const, confidence: 0.85 })) },
      },
    });
    const lastIn = s.messages.filter((m) => m[0] === 'in').at(-1);
    const last = s.messages.at(-1)!;
    const conversation = await prisma.conversation.create({
      data: {
        accountId: account.id,
        personId: person.id,
        channelId: s.channelId,
        assigneeId: s.assigneeId,
        status: s.status,
        aiState: s.aiState,
        aiEnabled: s.aiState !== 'PAUSED',
        summary: s.summary,
        referral: s.referral,
        unreadCount: s.unread ?? 0,
        lastMessageAt: minutesAgo(last[2]),
        lastInboundAt: lastIn ? minutesAgo(lastIn[2]) : undefined,
        lastMessagePreview: last[1].slice(0, 140),
        awaitingSince: s.awaiting && lastIn ? minutesAgo(lastIn[2]) : null,
        slaDueAt: s.awaiting && lastIn ? new Date(minutesAgo(lastIn[2]).getTime() + 5 * 60_000) : null,
        firstResponseAt: minutesAgo(s.messages[0][2] - 1),
        createdAt: minutesAgo(s.messages[0][2]),
      },
    });
    // Lectura por persona (D6): cada miembro del equipo arranca con los mismos mensajes sin leer que indica `unread`.
    const inboundTimes = s.messages.filter((m) => m[0] === 'in').map((m) => minutesAgo(m[2]).getTime()).sort((a, b) => a - b);
    const unread = Math.min(s.unread ?? 0, inboundTimes.length);
    // Los mensajes se crean unos milisegundos después de calcular estas horas: el margen de 30 s evita que el último leído cuente como nuevo.
    const readUntil = unread === 0 ? new Date() : new Date(unread < inboundTimes.length ? inboundTimes[inboundTimes.length - unread - 1] + 30_000 : inboundTimes[0] - 60_000);
    const teamMembers = await prisma.membership.findMany({ where: { accountId: account.id }, select: { userId: true } });
    await prisma.conversationUserState.createMany({
      data: teamMembers.map((m) => ({ accountId: account.id, userId: m.userId, conversationId: conversation.id, lastReadAt: readUntil })),
    });
    for (const [dir, text, ago] of s.messages) {
      await prisma.message.create({
        data: {
          accountId: account.id,
          conversationId: conversation.id,
          direction: dir === 'in' ? 'INBOUND' : 'OUTBOUND',
          senderType: dir === 'in' ? 'CONTACT' : dir === 'ai' ? 'AI' : dir === 'note' ? 'AI' : 'USER',
          senderUserId: dir === 'out' ? s.assigneeId : null,
          type: dir === 'note' ? 'NOTE' : 'TEXT',
          body: text,
          status: dir === 'in' ? 'RECEIVED' : 'READ',
          aiModel: dir === 'ai' ? 'mock-small' : null,
          createdAt: minutesAgo(ago),
        },
      });
    }
    const st = stage(s.stageName);
    await prisma.opportunity.create({
      data: {
        accountId: account.id,
        pipelineId,
        stageId: st.id,
        personId: person.id,
        conversationId: conversation.id,
        ownerId: s.assigneeId,
        title: `${s.name.split(' ')[0]} · ${s.value >= 1_000_000 ? 'Plan Empresa' : s.value >= 450_000 ? 'Plan Pro' : 'Plan Básico'}`,
        value: s.value,
        stageEnteredAt: i === 2 ? daysAgo(9) : minutesAgo(s.messages[0][2]),
        closedAt: st.kind === 'OPEN' ? null : daysAgo(3),
        attribution: s.referral ? { ctwa_clid: s.referral.ctwa_clid, ad_id: s.referral.source_id } : undefined,
      },
    });
    if (s.assigneeId && s.status === 'OPEN') {
      await prisma.task.create({
        data: {
          accountId: account.id,
          personId: person.id,
          conversationId: conversation.id,
          assigneeId: s.assigneeId,
          title: i === 0 ? 'Enviar enlace de pago Wompi' : 'Responder objeción de precio con descuento anual',
          dueAt: i === 0 ? minutesAgo(-30) : minutesAgo(60),
          isNextAction: true,
          suggestedByAi: true,
          reason: i === 0 ? 'La persona preguntó cómo pagar' : 'Objeción de precio detectada',
        },
      });
    }
  }

  // Gasto de IA de ejemplo para el panel central.
  const convs = await prisma.conversation.findMany({ where: { accountId: account.id }, select: { id: true } });
  for (let d = 0; d < 14; d++) {
    for (const c of convs.slice(0, 3)) {
      await prisma.aiUsage.create({
        data: {
          accountId: account.id,
          conversationId: c.id,
          task: d % 3 === 0 ? 'SUMMARIZE' : 'REPLY',
          provider: 'mock',
          model: d % 5 === 0 ? 'mock-backup' : 'mock-small',
          inputTokens: 1800 + d * 40,
          outputTokens: 220 + d * 5,
          cachedTokens: 1200,
          costUsd: (1800 * 1 + 220 * 5 + 1200 * 0.1) / 1_000_000 * (1 + d / 10),
          isFallback: d % 5 === 0,
          createdAt: daysAgo(d),
        },
      });
    }
  }

  console.log('\n✅ Datos de demo listos. ' + (process.env.SEED_PASSWORD ? 'Contraseña para todos: la definida en SEED_PASSWORD.' : 'Contraseña para todos: ' + PASSWORD));
  console.table([
    { rol: 'Operador plataforma', correo: operator.email },
    { rol: 'Propietario', correo: owner.email },
    { rol: 'Gerente', correo: manager.email },
    { rol: 'Asesor', correo: advisor1.email },
    { rol: 'Asesor', correo: advisor2.email },
    { rol: 'Observador', correo: viewer.email },
    { rol: 'Otra cuenta (aislada)', correo: otherOwner.email },
  ]);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
