import { describe, it, expect } from 'vitest';
import { scheduleError } from './WeeklyScheduleEditor';
const day = (intervals: { start: string; end: string }[], is_open = true) => [
  { day_of_week: 1, is_open, intervals },
];
describe('weekly schedule validation', () => {
  it('accepts split days without discarding intervals', () =>
    expect(
      scheduleError(
        day([
          { start: '08:15', end: '12:00' },
          { start: '13:00', end: '17:30' },
        ]),
      ),
    ).toBe(''));
  it('rejects invalid time, inverted intervals and overlaps', () => {
    for (const intervals of [
      [{ start: '25:00', end: '26:00' }],
      [{ start: '18:00', end: '08:00' }],
      [
        { start: '08:00', end: '12:00' },
        { start: '11:00', end: '16:00' },
      ],
    ])
      expect(scheduleError(day(intervals))).not.toBe('');
  });
  it('does not require intervals for a closed day', () =>
    expect(scheduleError(day([], false))).toBe(''));
});
