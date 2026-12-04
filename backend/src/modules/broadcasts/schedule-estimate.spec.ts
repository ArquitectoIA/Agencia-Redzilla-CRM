import type { HolidayCalendar } from './legal-hours.js';
import { days } from './schedule-estimate.js';

const bogota = (iso: string) => new Date(`${iso}:00-05:00`);
const holidays: HolidayCalendar = { dates: new Set(['2026-12-08']), coveredThrough: '2027-12-31' };

describe('días que tomará una difusión', () => {
  it('D19/D25: 600 con cupo 250 toma 3 días (225, 225 y 150)', () => {
    expect(days({ recipients: 600, limit: 250, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(3);
  });

  it('lo que cabe en el cupo de un día toma 1', () => {
    expect(days({ recipients: 225, limit: 250, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(1);
    expect(days({ recipients: 226, limit: 250, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(2);
    expect(days({ recipients: 1, limit: 250, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(1);
  });

  it('nunca da menos de 1, ni con público vacío', () => {
    expect(days({ recipients: 0, limit: 250, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(1);
  });

  it('cuenta los días del calendario: domingo y festivo alargan la espera', () => {
    // Viernes 4, sábado 5, (domingo 6 cerrado), lunes 7: tres días de envío en cuatro del calendario.
    expect(days({ recipients: 600, limit: 250, startAt: bogota('2026-12-04T09:00'), holidays })).toBe(4);
    // Lunes 7, (martes 8 festivo), miércoles 9: dos días de envío en tres del calendario.
    expect(days({ recipients: 450, limit: 250, startAt: bogota('2026-12-07T09:00'), holidays })).toBe(3);
  });

  it('si se empieza con el día ya cerrado, ese día no envía pero sí cuenta', () => {
    expect(days({ recipients: 225, limit: 250, startAt: bogota('2026-12-14T19:00'), holidays })).toBe(2);
    expect(days({ recipients: 225, limit: 250, startAt: bogota('2026-12-12T15:00'), holidays })).toBe(3); // sábado tarde → lunes
  });

  it('con un cupo mínimo no se queda dando vueltas', () => {
    expect(days({ recipients: 3, limit: 1, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(3);
    expect(days({ recipients: 3, limit: 0, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(3);
  });

  it('si el calendario cargado se acaba antes, devuelve los días hasta donde alcanza', () => {
    const short: HolidayCalendar = { dates: new Set(), coveredThrough: '2026-12-15' };
    expect(days({ recipients: 2250, limit: 250, startAt: bogota('2026-12-14T09:00'), holidays: short })).toBe(2);
  });
});
