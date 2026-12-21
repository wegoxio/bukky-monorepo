'use client';
import type { BusinessHours } from '@/types/location.types';
import TimePicker, { isTime } from './TimePicker';
import Toggle from './Toggle';
const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export function scheduleError(hours: BusinessHours[]) {
  return hours.some(
    (day) =>
      day.is_open &&
      (!day.intervals.length ||
        day.intervals.some(
          (interval, i) =>
            !isTime(interval.start) ||
            !isTime(interval.end) ||
            interval.start >= interval.end ||
            (i > 0 && interval.start < day.intervals[i - 1].end),
        )),
  )
    ? 'Revisa los horarios: el cierre debe ser posterior a la apertura y los intervalos no deben solaparse.'
    : '';
}
export default function WeeklyScheduleEditor({
  value,
  onChange,
}: {
  value: BusinessHours[];
  onChange: (value: BusinessHours[]) => void;
}) {
  function update(index: number, patch: Partial<BusinessHours>) {
    onChange(value.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  }
  return (
    <div className="weekly-schedule">
      <p className="mb-4 text-sm text-muted">
        Horario de apertura · formato de 24 horas. Puedes escribir una hora exacta o elegirla.
      </p>
      {[1, 2, 3, 4, 5, 6, 0].map((day) => {
        const index = value.findIndex((d) => d.day_of_week === day);
        if (index < 0) return null;
        const item = value[index];
        const error = scheduleError([item]);
        return (
          <div key={day} className="schedule-day">
            <div className="flex items-center justify-between gap-3">
              <strong className="text-sm">{days[day]}</strong>
              <Toggle
                checked={item.is_open}
                label={`Abrir ${days[day]}`}
                onChange={(is_open) =>
                  update(index, {
                    is_open,
                    intervals: item.intervals.length
                      ? item.intervals
                      : [{ start: '09:00', end: '18:00' }],
                  })
                }
              />
            </div>
            <div className="space-y-2">
              {item.is_open ? (
                item.intervals.map((interval, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <TimePicker
                      label={`Apertura ${days[day]} ${i + 1}`}
                      value={interval.start}
                      onChange={(start) =>
                        update(index, {
                          intervals: item.intervals.map((v, j) => (j === i ? { ...v, start } : v)),
                        })
                      }
                    />
                    <span className="text-muted">—</span>
                    <TimePicker
                      label={`Cierre ${days[day]} ${i + 1}`}
                      value={interval.end}
                      onChange={(end) =>
                        update(index, {
                          intervals: item.intervals.map((v, j) => (j === i ? { ...v, end } : v)),
                        })
                      }
                    />
                  </div>
                ))
              ) : (
                <p className="py-2 text-sm text-muted">Cerrado</p>
              )}
              {error && (
                <p role="alert" className="text-xs text-danger">
                  Introduce horas válidas, sin solapamientos, con cierre posterior a apertura.
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
