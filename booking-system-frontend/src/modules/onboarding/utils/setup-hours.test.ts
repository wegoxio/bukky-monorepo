import { describe, expect, it } from 'vitest';
import { validateHours } from './setup-hours';
const day = (start: string, end: string) => [
  { day_of_week: 1, is_open: true, intervals: [{ start, end }] },
];
describe('Horarios del alta guiada', () => {
  it('admite jornada partida y disponibilidad dentro de apertura', () => {
    expect(() => validateHours(day('10:00', '13:00'), day('09:00', '18:00'))).not.toThrow();
    expect(() =>
      validateHours([
        {
          ...day('09:00', '13:00')[0],
          intervals: [
            { start: '09:00', end: '13:00' },
            { start: '16:00', end: '20:00' },
          ],
        },
      ]),
    ).not.toThrow();
  });
  it('rechaza días cerrados y franjas invertidas con mensaje específico', () => {
    expect(() => validateHours([])).toThrow('al menos un día');
    expect(() => validateHours(day('18:00', '09:00'))).toThrow('lunes');
  });
  it('rechaza solapamientos y disponibilidad fuera de apertura', () => {
    expect(() =>
      validateHours([
        {
          ...day('09:00', '13:00')[0],
          intervals: [
            { start: '09:00', end: '13:00' },
            { start: '12:00', end: '20:00' },
          ],
        },
      ]),
    ).toThrow('superponen');
    expect(() => validateHours(day('08:00', '17:00'), day('09:00', '18:00'))).toThrow(
      'dentro de la apertura',
    );
  });
});
