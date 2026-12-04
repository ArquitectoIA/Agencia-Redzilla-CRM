/**
 * Datos de referencia de las difusiones: tarifas de Meta por mensaje de plantilla y festivos de Colombia.
 * Son de plataforma (iguales para todas las cuentas). Se siembran siempre, también sobre una base que ya tiene datos:
 * repetir la siembra no duplica ni cambia nada.
 */
import type { PrismaClient } from '../src/generated/prisma/client.js';

type Category = 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';

/**
 * Tarifa de lista de Meta para destinatarios en Colombia, en USD por mensaje (primer tramo de volumen).
 * Fuente: hojas de tarifas de https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
 * leídas el 2026-12-04. La hoja vigente rige desde el 2026-10-01; la de tarifas futuras sube utilidad y
 * autenticación el 2027-01-01. Al cambiar Meta sus tarifas se añade una fila nueva con su fecha; no se edita la vieja.
 */
export const WHATSAPP_RATES: { category: Category; price: number; effectiveFrom: string }[] = [
  { category: 'MARKETING', price: 0.0125, effectiveFrom: '2026-10-01' },
  { category: 'UTILITY', price: 0.0008, effectiveFrom: '2026-10-01' },
  { category: 'AUTHENTICATION', price: 0.0008, effectiveFrom: '2026-10-01' },
  { category: 'UTILITY', price: 0.002, effectiveFrom: '2027-01-01' },
  { category: 'AUTHENTICATION', price: 0.002, effectiveFrom: '2027-01-01' },
];

/**
 * Festivos de Colombia 2026 y 2027 (Ley 51 de 1983: los trasladables pasan al lunes siguiente; Pascua 2026 = 5 de
 * abril, Pascua 2027 = 28 de marzo). Contrastados con calendarios publicados el 2026-12-04:
 * https://www.portafolio.co/tendencias/sociales/con-el-festivo-de-julio-que-dejo-petro-colombia-tendra-19-festivos-en-2027-asi-queda-el-calendario-de-descansos-506909
 * El festivo de Nuestra Señora de Chiquinquirá (Ley 2578 de 2026) se incluye: ante la duda, ese día no se envía.
 */
export const HOLIDAYS_CO: { date: string; name: string; movedToMonday?: boolean }[] = [
  { date: '2026-01-01', name: 'Año Nuevo' },
  { date: '2026-01-12', name: 'Reyes Magos', movedToMonday: true },
  { date: '2026-03-23', name: 'San José', movedToMonday: true },
  { date: '2026-04-02', name: 'Jueves Santo' },
  { date: '2026-04-03', name: 'Viernes Santo' },
  { date: '2026-05-01', name: 'Día del Trabajo' },
  { date: '2026-05-18', name: 'Ascensión del Señor', movedToMonday: true },
  { date: '2026-06-08', name: 'Corpus Christi', movedToMonday: true },
  { date: '2026-06-15', name: 'Sagrado Corazón de Jesús', movedToMonday: true },
  { date: '2026-06-29', name: 'San Pedro y San Pablo', movedToMonday: true },
  { date: '2026-07-13', name: 'Nuestra Señora del Rosario de Chiquinquirá', movedToMonday: true },
  { date: '2026-07-20', name: 'Día de la Independencia' },
  { date: '2026-08-07', name: 'Batalla de Boyacá' },
  { date: '2026-08-17', name: 'Asunción de la Virgen', movedToMonday: true },
  { date: '2026-10-12', name: 'Día de la Diversidad Étnica y Cultural', movedToMonday: true },
  { date: '2026-11-02', name: 'Todos los Santos', movedToMonday: true },
  { date: '2026-11-16', name: 'Independencia de Cartagena', movedToMonday: true },
  { date: '2026-12-08', name: 'Inmaculada Concepción' },
  { date: '2026-12-25', name: 'Navidad' },
  { date: '2027-01-01', name: 'Año Nuevo' },
  { date: '2027-01-11', name: 'Reyes Magos', movedToMonday: true },
  { date: '2027-03-22', name: 'San José', movedToMonday: true },
  { date: '2027-03-25', name: 'Jueves Santo' },
  { date: '2027-03-26', name: 'Viernes Santo' },
  { date: '2027-05-01', name: 'Día del Trabajo' },
  { date: '2027-05-10', name: 'Ascensión del Señor', movedToMonday: true },
  { date: '2027-05-31', name: 'Corpus Christi', movedToMonday: true },
  { date: '2027-06-07', name: 'Sagrado Corazón de Jesús', movedToMonday: true },
  { date: '2027-07-05', name: 'San Pedro y San Pablo', movedToMonday: true },
  { date: '2027-07-12', name: 'Nuestra Señora del Rosario de Chiquinquirá', movedToMonday: true },
  { date: '2027-07-20', name: 'Día de la Independencia' },
  { date: '2027-08-07', name: 'Batalla de Boyacá' },
  { date: '2027-08-16', name: 'Asunción de la Virgen', movedToMonday: true },
  { date: '2027-10-18', name: 'Día de la Diversidad Étnica y Cultural', movedToMonday: true },
  { date: '2027-11-01', name: 'Todos los Santos', movedToMonday: true },
  { date: '2027-11-15', name: 'Independencia de Cartagena', movedToMonday: true },
  { date: '2027-12-08', name: 'Inmaculada Concepción' },
  { date: '2027-12-25', name: 'Navidad' },
];

const utcDay = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function seedBroadcastReference(prisma: Pick<PrismaClient, 'whatsappRate' | 'holiday'>) {
  await prisma.whatsappRate.createMany({
    data: WHATSAPP_RATES.map((r) => ({ countryCode: 'CO', category: r.category, price: r.price, currency: 'USD', effectiveFrom: utcDay(r.effectiveFrom) })),
    skipDuplicates: true,
  });
  await prisma.holiday.createMany({
    data: HOLIDAYS_CO.map((h) => ({ countryCode: 'CO', date: utcDay(h.date), name: h.name })),
    skipDuplicates: true,
  });
}
