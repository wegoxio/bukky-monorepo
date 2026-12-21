export type EffectiveSubscriptionStatus =
  'NOT_CONFIGURED' | 'SCHEDULED' | 'TRIALING' | 'ACTIVE' | 'GRACE' | 'EXPIRED' | 'CANCELED';

export type SubscriptionClock = {
  status: string;
  current_period_start: Date | string;
  current_period_end: Date | string;
  grace_end_at?: Date | string | null;
  cancel_at_period_end?: boolean;
};

export function effectiveSubscriptionStatus(
  subscription: SubscriptionClock | null,
  now = new Date(),
): EffectiveSubscriptionStatus {
  if (!subscription) return 'NOT_CONFIGURED';
  if (subscription.status === 'CANCELED') return 'CANCELED';
  if (subscription.status === 'EXPIRED') return 'EXPIRED';
  if (new Date(subscription.current_period_start).getTime() > now.getTime()) return 'SCHEDULED';
  const end = new Date(subscription.current_period_end).getTime();
  if (end > now.getTime()) return subscription.status === 'TRIALING' ? 'TRIALING' : 'ACTIVE';
  if (subscription.cancel_at_period_end) return 'CANCELED';
  const graceEnd = subscription.grace_end_at
    ? new Date(subscription.grace_end_at).getTime()
    : end + 7 * 86400000;
  return graceEnd > now.getTime() ? 'GRACE' : 'EXPIRED';
}

export function hasCommercialCoverage(status: EffectiveSubscriptionStatus): boolean {
  return ['TRIALING', 'ACTIVE', 'GRACE'].includes(status);
}

/** Preserve the original calendar day, clamping at the end of shorter months. */
export function addBillingMonths(start: Date, months: number): Date {
  const result = new Date(start);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export function consumptionWindow(start: Date, end: Date, now = new Date()) {
  // Grace retains the last consumption window; it never creates an inverted range.
  now = new Date(Math.max(start.getTime(), Math.min(now.getTime(), end.getTime() - 1)));
  let index = Math.max(
    0,
    (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + now.getUTCMonth() - start.getUTCMonth(),
  );
  while (index > 0 && addBillingMonths(start, index) > now) index -= 1;
  const windowStart = addBillingMonths(start, index);
  const next = addBillingMonths(start, index + 1);
  return { start: windowStart, end: next < end ? next : end };
}

export function renewalEnd(start: Date, end: Date, months: number): Date {
  const index =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
  return addBillingMonths(start, index).getTime() === end.getTime()
    ? addBillingMonths(start, index + months)
    : addBillingMonths(end, months);
}
