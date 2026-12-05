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

  it('cuenta solo los días con horario abierto: domingo y festivo no suman', () => {
    // Viernes 4, sábado 5, (domingo 6 cerrado), lunes 7: tres días de envío.
    expect(days({ recipients: 600, limit: 250, startAt: bogota('2026-12-04T09:00'), holidays })).toBe(3);
    // Lunes 7, (martes 8 festivo), miércoles 9: dos días de envío.
    expect(days({ recipients: 450, limit: 250, startAt: bogota('2026-12-07T09:00'), holidays })).toBe(2);
  });

  it('el día de inicio cuenta si todavía le queda horario, aunque no haya abierto', () => {
    expect(days({ recipients: 225, limit: 250, startAt: bogota('2026-12-14T06:00'), holidays })).toBe(1);
    expect(days({ recipients: 226, limit: 250, startAt: bogota('2026-12-14T06:00'), holidays })).toBe(2);
  });

  it('si se empieza con el día ya cerrado, ese día no cuenta y el calendario limita igual', () => {
    expect(days({ recipients: 225, limit: 250, startAt: bogota('2026-12-14T19:00'), holidays })).toBe(1);
    // Calendario hasta el martes 15: empezando el lunes ya cerrado solo queda un día de envío.
    const short: HolidayCalendar = { dates: new Set(), coveredThrough: '2026-12-15' };
    expect(days({ recipients: 2250, limit: 250, startAt: bogota('2026-12-14T19:00'), holidays: short })).toBe(1);
    expect(days({ recipients: 2250, limit: 250, startAt: bogota('2026-12-14T09:00'), holidays: short })).toBe(2);
  });

  it('con un cupo mínimo no se queda dando vueltas', () => {
    expect(days({ recipients: 3, limit: 1, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(3);
    expect(days({ recipients: 3, limit: 0, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(3);
    expect(days({ recipients: 3, limit: Number.NaN, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(3);
    expect(days({ recipients: 3, limit: undefined as unknown as number, startAt: bogota('2026-12-14T09:00'), holidays })).toBe(3);
  });

  it('si el calendario cargado se acaba antes, devuelve los días hasta donde alcanza', () => {
    const short: HolidayCalendar = { dates: new Set(), coveredThrough: '2026-12-15' };
    expect(days({ recipients: 2250, limit: 250, startAt: bogota('2026-12-14T09:00'), holidays: short })).toBe(2);
  });
});
