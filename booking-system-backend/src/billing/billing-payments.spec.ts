import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { BillingService } from './billing.service';
import { BillingPayment } from './entities/payment.entity';
import { BillingSubscription } from './entities/subscription.entity';
import { BillingInvoice } from './entities/invoice.entity';
import { BillingPlanPrice } from './entities/plan-price.entity';
import { BillingAccount } from './entities/billing-account.entity';

describe('manual payment contract integrity', () => {
  const service = new BillingService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const limits = {
    active_admins: 1,
    active_employees: 3,
    active_services: 10,
    monthly_bookings: 300,
    locations: 1,
  };
  const features = {
    mfa: true,
    advanced_reports: false,
    excel_exports: false,
    full_branding: false,
    audit_history_days: 30,
  };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-15T12:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  function fixture(paid = 0) {
    const subscription = Object.assign(new BillingSubscription(), {
      id: 'existing',
      billing_account_id: 'account',
      plan_id: 'plan',
      status: 'ACTIVE',
      current_period_start: new Date('2026-03-01T12:00Z'),
      current_period_end: new Date('2026-04-01T12:00Z'),
      limits_snapshot: limits,
      features_snapshot: features,
      plan: { id: 'plan', name: 'Base' },
    });
    const invoice: BillingInvoice = Object.assign(new BillingInvoice(), {
      id: 'invoice',
      status: 'OPEN' as const,
      currency: 'USD',
      total_minor: 2999,
      plan_price_id: 'price',
      metadata: { limits_snapshot: limits, features_snapshot: features },
    });
    const account = Object.assign(new BillingAccount(), { id: 'account', status: 'ACTIVE' });
    const subscriptionRepo = {
      findOne: jest.fn().mockResolvedValue(subscription),
      create: jest.fn((value: unknown) => value),
      save: jest.fn((value: unknown) => Promise.resolve(value)),
      update: jest.fn(),
    };
    const paymentRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((value: unknown) => value),
      save: jest.fn((value: unknown) => Promise.resolve(value)),
    };
    const plainRepo = { save: jest.fn((value: unknown) => Promise.resolve(value)) };
    const manager = {
      query: jest.fn().mockResolvedValue([{ paid_minor: String(paid) }]),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === BillingPayment) return paymentRepo;
        if (entity === BillingSubscription) return subscriptionRepo;
        if (entity === BillingPlanPrice)
          return {
            findOne: jest.fn().mockResolvedValue({
              id: 'price',
              plan_id: 'plan',
              interval: 'MONTH',
              plan: {
                id: 'plan',
                name: 'Base',
                limits: { ...limits, monthly_bookings: 999 },
                features,
              },
            }),
          };
        return plainRepo;
      }),
    };
    const pay = (amount: number) =>
      service['applyManualPayment'](
        manager as unknown as EntityManager,
        account,
        invoice,
        {
          invoice_id: invoice.id,
          reference: 'transfer-1',
          amount_minor: amount,
          method: 'BANK_TRANSFER',
        },
        'admin',
      );
    return { pay, subscription, invoice, subscriptionRepo, paymentRepo };
  }

  it('extends prepaid coverage without resetting consumption or expiring history', async () => {
    const f = fixture();
    const result = await f.pay(2999);
    expect(result.subscription?.id).toBe('existing');
    expect(result.subscription?.current_period_start.toISOString()).toBe(
      '2026-03-01T12:00:00.000Z',
    );
    expect(result.subscription?.current_period_end.toISOString()).toBe('2026-05-01T12:00:00.000Z');
    expect(result.subscription?.limits_snapshot.monthly_bookings).toBe(300);
    expect(f.subscriptionRepo.update).not.toHaveBeenCalled();
    expect(f.invoice.metadata.coverage_start).toBe('2026-04-01T12:00:00.000Z');
  });
  it('records an installment without activating a new plan', async () => {
    const f = fixture();
    const result = await f.pay(1000);
    expect(result.remainingMinor).toBe(1999);
    expect(f.invoice.status).toBe('PARTIALLY_PAID');
    expect(f.subscriptionRepo.save).not.toHaveBeenCalled();
  });
  it('rejects the exact overpayment instead of silently truncating it', async () => {
    const f = fixture(1000);
    await expect(f.pay(2000)).rejects.toBeInstanceOf(BadRequestException);
    expect(f.paymentRepo.save).not.toHaveBeenCalled();
  });
  it('settles a non-subscription invoice without granting commercial access', async () => {
    const f = fixture();
    f.invoice.plan_price_id = null;
    const result = await f.pay(2999);
    expect(f.invoice.status).toBe('PAID');
    expect(result.activated).toBe(false);
    expect(f.subscriptionRepo.save).not.toHaveBeenCalled();
  });
});
