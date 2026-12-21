import { BadRequestException } from '@nestjs/common';
import {
  formatDateInTimeZone,
  getDayOfWeekFromDateString,
  zonedDateTimeToUtc,
} from '../bookings/bookings.time-utils';
import type { BusinessHours } from './entities/location.entity';

export function validateLocationHours(timezone: string, hours: BusinessHours) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  } catch {
    throw new BadRequestException('La zona horaria de la sucursal no es válida.');
  }
  const days = new Set<number>();
  for (const day of hours) {
    if (
      !day ||
      !Number.isInteger(day.day_of_week) ||
      day.day_of_week < 0 ||
      day.day_of_week > 6 ||
      days.has(day.day_of_week) ||
      typeof day.is_open !== 'boolean' ||
      !Array.isArray(day.intervals)
    )
      throw new BadRequestException('El horario de sucursal contiene días inválidos o repetidos.');
    days.add(day.day_of_week);
    const intervals = [...day.intervals].sort((a, b) =>
      String(a?.start).localeCompare(String(b?.start)),
    );
    if (day.is_open && !intervals.length)
      throw new BadRequestException('Indica al menos un intervalo para cada día abierto.');
    let end = '';
    for (const range of intervals) {
      if (
        !range ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(range.start) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(range.end) ||
        range.start >= range.end ||
        range.start < end
      )
        throw new BadRequestException(
          'Los intervalos de apertura deben ser válidos y no superponerse.',
        );
      end = range.end;
    }
  }
}

export function intersectOpeningHours<T extends { start: Date; end: Date }>(
  intervals: T[],
  location: { timezone: string; business_hours: BusinessHours },
): Array<{ start: Date; end: Date }> {
  return intervals.flatMap((interval) => {
    const dates = new Set([
      formatDateInTimeZone(interval.start, location.timezone),
      formatDateInTimeZone(new Date(interval.end.getTime() - 1), location.timezone),
    ]);
    return [...dates].flatMap((date) => {
      const day = location.business_hours.find(
        (item) => item.day_of_week === getDayOfWeekFromDateString(date),
      );
      if (!day?.is_open) return [];
      return day.intervals
        .map((range) => ({
          start: new Date(
            Math.max(
              interval.start.getTime(),
              zonedDateTimeToUtc(date, range.start, location.timezone).getTime(),
            ),
          ),
          end: new Date(
            Math.min(
              interval.end.getTime(),
              zonedDateTimeToUtc(date, range.end, location.timezone).getTime(),
            ),
          ),
        }))
        .filter((range) => range.end > range.start);
    });
  });
}
