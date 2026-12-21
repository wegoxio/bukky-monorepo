import {
  addBillingMonths,
  consumptionWindow,
  effectiveSubscriptionStatus,
  renewalEnd,
} from './billing-policy';

describe('contract coverage and calendar boundaries', () => {
  const period = {
    status: 'ACTIVE',
    current_period_start: new Date('2026-01-01Z'),
    current_period_end: new Date('2026-02-01Z'),
  };
  it('expires directly after the grace window, without requiring a previous read', () => {
    expect(effectiveSubscriptionStatus(period, new Date('2026-02-15Z'))).toBe('EXPIRED');
    expect(effectiveSubscriptionStatus(period, new Date('2026-02-04Z'))).toBe('GRACE');
  });
  it('does not grant access before coverage begins or after scheduled cancellation', () => {
    expect(effectiveSubscriptionStatus(period, new Date('2025-12-31Z'))).toBe('SCHEDULED');
    expect(
      effectiveSubscriptionStatus(
        { ...period, cancel_at_period_end: true },
        new Date('2026-02-01Z'),
      ),
    ).toBe('CANCELED');
  });
  it('clamps short months and preserves the original anniversary', () => {
    const start = new Date('2024-01-31T12:30:00Z');
    expect(addBillingMonths(start, 1).toISOString()).toBe('2024-02-29T12:30:00.000Z');
    expect(addBillingMonths(start, 2).toISOString()).toBe('2024-03-31T12:30:00.000Z');
  });
  it('preserves the anniversary when prepaying after a shorter month', () => {
    expect(
      renewalEnd(new Date('2026-01-31T12:30Z'), new Date('2026-02-28T12:30Z'), 1).toISOString(),
    ).toBe('2026-03-31T12:30:00.000Z');
    expect(
      renewalEnd(new Date('2026-01-31T12:30Z'), new Date('2026-03-03T12:30Z'), 1).toISOString(),
    ).toBe('2026-04-03T12:30:00.000Z');
  });
  it('uses monthly consumption windows for annual coverage', () => {
    const window = consumptionWindow(
      new Date('2026-01-31T12:30Z'),
      new Date('2027-01-31T12:30Z'),
      new Date('2026-04-02Z'),
    );
    expect(window.start.toISOString()).toBe('2026-03-31T12:30:00.000Z');
    expect(window.end.toISOString()).toBe('2026-04-30T12:30:00.000Z');
  });
});
