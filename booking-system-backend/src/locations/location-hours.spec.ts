import { intersectOpeningHours, validateLocationHours } from './location-hours';

describe('location opening policy', () => {
  const location = {
    timezone: 'America/Caracas',
    business_hours: [
      {
        day_of_week: 1,
        is_open: true,
        intervals: [
          { start: '09:00', end: '12:00' },
          { start: '14:00', end: '17:00' },
        ],
      },
    ],
  };
  it('intersects professional availability with local opening and closing breaks', () => {
    const result = intersectOpeningHours(
      [{ start: new Date('2026-12-14T12:00Z'), end: new Date('2026-12-14T22:00Z') }],
      location,
    );
    expect(result.map((range) => [range.start.toISOString(), range.end.toISOString()])).toEqual([
      ['2026-12-14T13:00:00.000Z', '2026-12-14T16:00:00.000Z'],
      ['2026-12-14T18:00:00.000Z', '2026-12-14T21:00:00.000Z'],
    ]);
  });
  it('offers no times on a closed day', () => {
    expect(
      intersectOpeningHours(
        [{ start: new Date('2026-12-15T12:00Z'), end: new Date('2026-12-15T22:00Z') }],
        location,
      ),
    ).toEqual([]);
  });
  it('rejects overlapping hours and invalid timezone', () => {
    expect(() => validateLocationHours('Invalid/Zone', [])).toThrow();
    expect(() =>
      validateLocationHours('UTC', [
        {
          day_of_week: 1,
          is_open: true,
          intervals: [
            { start: '10:00', end: '12:00' },
            { start: '11:00', end: '13:00' },
          ],
        },
      ]),
    ).toThrow();
  });
});
