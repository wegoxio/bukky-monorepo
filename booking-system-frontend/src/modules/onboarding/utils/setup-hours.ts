import type { BusinessHours } from '@/types/location.types';
const days = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export function validateHours(hours: BusinessHours[], opening?: BusinessHours[]) {
  if (!hours.some((day) => day.is_open && day.intervals.length))
    throw Error('Selecciona al menos un día de atención y su horario.');
  for (const day of hours.filter((d) => d.is_open)) {
    if (!day.intervals.length) throw Error(`Añade una franja para el ${days[day.day_of_week]}.`);
    let previousEnd = '';
    for (const interval of [...day.intervals].sort((a, b) => a.start.localeCompare(b.start))) {
      if (
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(interval.start) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(interval.end) ||
        interval.start >= interval.end
      )
        throw Error(
          `Revisa el ${days[day.day_of_week]}: la hora de cierre debe ser posterior a la de inicio.`,
        );
      if (interval.start < previousEnd)
        throw Error(`Las franjas del ${days[day.day_of_week]} se superponen. Ajusta sus horas.`);
      if (
        opening &&
        !opening
          .find((d) => d.day_of_week === day.day_of_week && d.is_open)
          ?.intervals.some((r) => r.start <= interval.start && r.end >= interval.end)
      )
        throw Error(
          `La disponibilidad del ${days[day.day_of_week]} debe estar dentro de la apertura. Usa «Usar horario de apertura» o ajusta la franja.`,
        );
      previousEnd = interval.end;
    }
  }
}
