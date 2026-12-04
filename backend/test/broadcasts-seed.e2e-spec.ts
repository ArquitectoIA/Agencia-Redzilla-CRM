/**
 * Datos de referencia de las difusiones (plan difusiones T002; spec D19, D20, D22): tarifas de Meta y festivos de
 * Colombia. Contra la base de demo (pnpm db:seed). Sembrar dos veces no duplica nada.
 */
import { PrismaService } from '../src/infrastructure/prisma/prisma.service.js';
import { HOLIDAYS_CO, WHATSAPP_RATES, seedBroadcastReference } from '../prisma/seed-broadcasts.js';

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('Semilla de difusiones: tarifas y festivos (T002)', () => {
  const prisma = new PrismaService();

  beforeAll(async () => {
    await prisma.$connect();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('pnpm db:seed ya dejó las tarifas y los festivos', async () => {
    expect(await prisma.whatsappRate.count({ where: { countryCode: 'CO' } })).toBe(WHATSAPP_RATES.length);
    expect(await prisma.holiday.count({ where: { countryCode: 'CO' } })).toBe(HOLIDAYS_CO.length);
  });

  it('sembrar dos veces seguidas no duplica ni cambia nada', async () => {
    await seedBroadcastReference(prisma);
    const first = { rates: await prisma.whatsappRate.count({ where: { countryCode: 'CO' } }), holidays: await prisma.holiday.count({ where: { countryCode: 'CO' } }) };
    await seedBroadcastReference(prisma);
    expect({ rates: await prisma.whatsappRate.count({ where: { countryCode: 'CO' } }), holidays: await prisma.holiday.count({ where: { countryCode: 'CO' } }) }).toEqual(first);
    expect(first.rates).toBe(WHATSAPP_RATES.length);
    expect(first.holidays).toBe(HOLIDAYS_CO.length);
  });

  it('D19/D20: hoy hay tarifa vigente de promoción y de utilidad para Colombia, en dólares', async () => {
    const current = async (category: 'MARKETING' | 'UTILITY') =>
      prisma.whatsappRate.findFirst({ where: { countryCode: 'CO', category, effectiveFrom: { lte: day('2026-12-04') } }, orderBy: { effectiveFrom: 'desc' } });
    const marketing = await current('MARKETING');
    const utility = await current('UTILITY');
    expect(Number(marketing!.price)).toBe(0.0125);
    expect(Number(utility!.price)).toBe(0.0008);
    expect(marketing!.currency).toBe('USD');
    expect(utility!.currency).toBe('USD');
  });

  it('la tarifa de utilidad anunciada para 2027 rige desde el 1 de enero y no antes', async () => {
    const at = async (iso: string) =>
      Number((await prisma.whatsappRate.findFirstOrThrow({ where: { countryCode: 'CO', category: 'UTILITY', effectiveFrom: { lte: day(iso) } }, orderBy: { effectiveFrom: 'desc' } })).price);
    expect(await at('2026-12-31')).toBe(0.0008);
    expect(await at('2027-01-01')).toBe(0.002);
  });

  it('un país sin tarifa no tiene fila: el resumen dirá «sin tarifa»', async () => {
    expect(await prisma.whatsappRate.count({ where: { countryCode: 'US' } })).toBe(0);
  });

  it('D22: el 25 de diciembre es festivo en 2026 y 2027, y un día corriente no lo es', async () => {
    const isHoliday = async (iso: string) => (await prisma.holiday.count({ where: { countryCode: 'CO', date: day(iso) } })) === 1;
    expect(await isHoliday('2026-12-25')).toBe(true);
    expect(await isHoliday('2027-12-25')).toBe(true);
    expect(await isHoliday('2026-12-24')).toBe(false);
    expect(await isHoliday('2027-03-25')).toBe(true); // Jueves Santo 2027
    expect(await isHoliday('2027-01-11')).toBe(true); // Reyes trasladado a lunes
    expect(await isHoliday('2027-01-06')).toBe(false);
  });

  it('la lista cubre 2026 y 2027 completos, sin fechas repetidas y con los trasladados en lunes', () => {
    const dates = HOLIDAYS_CO.map((h) => h.date);
    expect(new Set(dates).size).toBe(dates.length);
    // 18 de siempre más el de Chiquinquirá (Ley 2578 de 2026): 19 por año.
    for (const year of ['2026', '2027']) expect(dates.filter((d) => d.startsWith(year))).toHaveLength(19);
    expect(HOLIDAYS_CO.filter((h) => h.movedToMonday).length).toBe(22);
    for (const h of HOLIDAYS_CO.filter((x) => x.movedToMonday)) expect(day(h.date).getUTCDay(), `${h.date} ${h.name}`).toBe(1);
  });
});
