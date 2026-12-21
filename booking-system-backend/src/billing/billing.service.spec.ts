import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BillingService } from './billing.service';

describe('BillingService', () => {
  const accounts = { findOne: jest.fn(), update: jest.fn() };
  const plans = { find: jest.fn() };
  const prices = { find: jest.fn(), findOne: jest.fn() };
  const subscriptions = { findOne: jest.fn(), save: jest.fn() };
  const invoices = { find: jest.fn(), findOne: jest.fn() };
  const dataSource = { query: jest.fn(), transaction: jest.fn() };
  let service: BillingService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BillingService(
      accounts as never,
      plans as never,
      prices as never,
      subscriptions as never,
      invoices as never,
      dataSource as never,
    );
  });

  it('returns public plans with their active prices', async () => {
    plans.find.mockResolvedValue([{ id: 'plan-1', code: 'GROWTH' }]);
    prices.find.mockResolvedValue([{ id: 'price-1', plan_id: 'plan-1' }]);

    await expect(service.listPlans()).resolves.toEqual([
      { id: 'plan-1', code: 'GROWTH', prices: [{ id: 'price-1', plan_id: 'plan-1' }] },
    ]);
    expect(plans.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { is_active: true, is_public: true } }),
    );
  });

  it('allows the last contracted archived price to reach renewal invoice handling', async () => {
    accounts.findOne.mockResolvedValue({ id: 'account-1' });
    prices.findOne.mockResolvedValue({
      id: 'price-1',
      is_active: false,
      plan: { is_active: true, is_public: true },
    });
    subscriptions.findOne.mockResolvedValue({ plan_price_id: 'price-1', status: 'EXPIRED' });
    invoices.findOne.mockResolvedValue({ id: 'open-invoice' });
    await expect(
      service.requestPlan('tenant-1', { plan_price_id: 'price-1', interval: 'MONTH' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prices.findOne).toHaveBeenCalledWith({
      where: { id: 'price-1', interval: 'MONTH' },
      relations: { plan: true },
    });
  });

  it('rejects archived prices that are not the current contract', async () => {
    accounts.findOne.mockResolvedValue({ id: 'account-1' });
    prices.findOne.mockResolvedValue({
      id: 'price-1',
      is_active: false,
      plan: { is_active: true, is_public: true },
    });
    subscriptions.findOne.mockResolvedValue({ plan_price_id: 'price-2' });
    await expect(
      service.requestPlan('tenant-1', { plan_price_id: 'price-1', interval: 'MONTH' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('mirrors billing lifecycle events into the tenant audit log', async () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    const eventRepository = { create: jest.fn((value) => value), save: jest.fn() };
    const auditService = { log: jest.fn() };
    const auditedService = new BillingService(
      accounts as never,
      plans as never,
      prices as never,
      subscriptions as never,
      invoices as never,
      dataSource as never,
      undefined,
      eventRepository as never,
      undefined,
      undefined,
      undefined,
      undefined,
      auditService as never,
    );

    await (
      auditedService as unknown as {
        recordEvent: (...args: unknown[]) => Promise<void>;
      }
    ).recordEvent(
      'tenant-1',
      'account-1',
      'PLAN_UPGRADED',
      'Plan actualizado de Esencial a Crecimiento mediante pago manual.',
      'user-1',
      'subscription-1',
      'invoice-1',
      { new_plan_id: 'plan-2' },
    );

    expect(eventRepository.save).toHaveBeenCalled();
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant_id: 'tenant-1',
        actor_user_id: 'user-1',
        action: 'PLAN_UPGRADED',
        entity: 'billing_invoice',
        entity_id: 'invoice-1',
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        metadata: expect.objectContaining({ new_plan_id: 'plan-2' }),
      }),
      undefined,
    );
  });

  /* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/require-await */
  it('rejects an expired coupon and an exhausted promotion', () => {
    const validate = (
      service as unknown as { assertCouponAvailable: (coupon: unknown, currency: string) => void }
    ).assertCouponAvailable.bind(service);
    expect(() =>
      validate(
        {
          is_active: true,
          currency: 'USD',
          valid_from: null,
          valid_until: new Date('2020-01-01'),
          max_redemptions: null,
          redemption_count: 0,
        },
        'USD',
      ),
    ).toThrow(BadRequestException);
    expect(() =>
      validate(
        {
          is_active: true,
          currency: 'USD',
          valid_from: null,
          valid_until: null,
          max_redemptions: 2,
          redemption_count: 2,
        },
        'USD',
      ),
    ).toThrow(BadRequestException);
  });

  it('keeps the invoice partially paid and does not activate a plan before full settlement', async () => {
    const paymentRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
    };
    const invoiceRepository = { save: jest.fn(async (value) => value) };
    const manager = {
      query: jest.fn().mockResolvedValue([{ paid_minor: '300' }]),
      getRepository: jest.fn((entity) =>
        entity.name === 'BillingPayment' ? paymentRepository : invoiceRepository,
      ),
    };
    const invoice = {
      id: 'invoice-1',
      billing_account_id: 'account-1',
      status: 'OPEN',
      total_minor: 1000,
      currency: 'USD',
      number: 'BKY-1',
    };
    const result = await (
      service as unknown as {
        applyManualPayment: (
          ...args: unknown[]
        ) => Promise<{ activated: boolean; remainingMinor: number }>;
      }
    ).applyManualPayment(
      manager,
      { id: 'account-1' },
      invoice,
      { invoice_id: 'invoice-1', reference: 'REF-PARTIAL', amount_minor: 200, method: 'ZELLE' },
      'user-1',
    );
    expect(result).toMatchObject({ activated: false, remainingMinor: 500 });
    expect(invoice).toMatchObject({ status: 'PARTIALLY_PAID' });
    expect(paymentRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ amount_minor: 200, method: 'ZELLE' }),
    );
  });
  /* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/require-await */

  it('rejects an operation when the contracted limit is exhausted', async () => {
    jest.spyOn(service, 'getTenantBilling').mockResolvedValue({
      subscription: {
        status: 'ACTIVE',
        limits_snapshot: { active_employees: 2 },
        current_period_start: new Date(Date.now() - 86400000),
        current_period_end: new Date(Date.now() + 86400000),
      },
      usage: { active_employees: 2 },
    } as never);

    await expect(service.assertWithinLimit('tenant-1', 'active_employees')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('allows an operation while usage remains below the contracted limit', async () => {
    jest.spyOn(service, 'getTenantBilling').mockResolvedValue({
      subscription: {
        status: 'TRIALING',
        limits_snapshot: { monthly_bookings: 500 },
        current_period_start: new Date(Date.now() - 86400000),
        current_period_end: new Date(Date.now() + 86400000),
      },
      usage: { monthly_bookings: 42 },
    } as never);

    await expect(
      service.assertWithinLimit('tenant-1', 'monthly_bookings'),
    ).resolves.toBeUndefined();
  });

  it('rejects a feature that is not included in the subscription snapshot', async () => {
    jest.spyOn(service, 'getEntitlements').mockResolvedValue({
      available: true,
      status: 'ACTIVE',
      limits: null,
      features: { advanced_reports: false },
    });

    await expect(service.assertFeature('tenant-1', 'advanced_reports')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('allows an included feature for an available subscription', async () => {
    jest.spyOn(service, 'getEntitlements').mockResolvedValue({
      available: true,
      status: 'ACTIVE',
      limits: null,
      features: { mfa: true },
    });

    await expect(service.assertFeature('tenant-1', 'mfa')).resolves.toBeUndefined();
  });

  it('records a tenant plan-change request without creating an invoice', async () => {
    accounts.findOne.mockResolvedValue({ id: 'account-1', tenant_id: 'tenant-1' });
    prices.findOne.mockResolvedValue({
      id: 'price-1',
      interval: 'MONTH',
      amount_minor: 1900,
      currency: 'USD',
      plan: { id: 'plan-1', name: 'Crecimiento', is_active: true, is_public: true },
    });
    dataSource.query.mockResolvedValueOnce([
      {
        tenant_name: 'Salón ejemplo',
        requester_name: 'Ana',
        requester_email: 'ana@example.com',
        current_plan_name: 'Esencial',
        current_plan_sort_order: 20,
      },
    ]);

    await expect(
      service.requestPlanChange(
        { plan_price_id: 'price-1', interval: 'MONTH' },
        { sub: 'user-1', role: 'TENANT_ADMIN', tenant_id: 'tenant-1' },
      ),
    ).resolves.toEqual({
      requested: true,
      plan: 'Crecimiento',
      interval: 'MONTH',
      request_kind: 'PLAN_CHANGE',
    });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  const queueUsageNotifications = async (
    operatingModel: 'SOLO_PROVIDER' | 'TEAM',
    limits: Record<string, number>,
    usage: Record<string, number>,
  ) => {
    const notificationRepository = {
      create: jest.fn((value: Record<string, unknown>) => value),
      save: jest.fn((value: Record<string, unknown>) => Promise.resolve(value)),
    };
    const serviceWithNotifications = new BillingService(
      accounts as never,
      plans as never,
      prices as never,
      subscriptions as never,
      invoices as never,
      dataSource as never,
      undefined,
      undefined,
      notificationRepository as never,
      undefined,
      undefined,
      undefined,
      undefined,
    );
    jest.spyOn(serviceWithNotifications, 'getTenantBilling').mockResolvedValue({
      tenant: {
        id: 'tenant-1',
        name: 'Negocio',
        slug: 'negocio',
        operating_model: operatingModel,
      },
      account: { id: 'account-1' },
      subscription: {
        id: 'subscription-1',
        status: 'ACTIVE',
        limits_snapshot: limits,
        current_period_start: new Date('2026-12-01T00:00:00.000Z'),
        current_period_end: new Date('2026-12-31T00:00:00.000Z'),
      },
      usage,
    } as never);
    dataSource.query.mockResolvedValue([{ email: 'owner@example.com', name: 'Dueña' }]);
    await (
      serviceWithNotifications as unknown as {
        queueLifecycleNotifications: (tenantId: string, now: Date) => Promise<void>;
      }
    ).queueLifecycleNotifications('tenant-1', new Date('2026-12-21T15:00:00.000Z'));
    return notificationRepository.save;
  };

  it('does not queue usage notices for individual accounts that already use the model quota', async () => {
    const save = await queueUsageNotifications(
      'SOLO_PROVIDER',
      {
        active_admins: 1,
        active_employees: 3,
        active_services: 20,
        monthly_bookings: 300,
      },
      {
        active_admins: 1,
        active_employees: 1,
        active_services: 1,
        monthly_bookings: 2,
      },
    );

    expect(save).not.toHaveBeenCalled();
  });

  it('keeps the usage notice for team accounts that reach a contracted limit', async () => {
    const save = await queueUsageNotifications(
      'TEAM',
      {
        active_admins: 1,
        active_employees: 3,
        active_services: 20,
        monthly_bookings: 300,
      },
      {
        active_admins: 1,
        active_employees: 1,
        active_services: 1,
        monthly_bookings: 2,
      },
    );

    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'USAGE_THRESHOLD', subject: 'Bukky: consumo al 100%' }),
    );
  });

  it('queues the usage notice for individual accounts that scale the plan and reach the new quota', async () => {
    const save = await queueUsageNotifications(
      'SOLO_PROVIDER',
      {
        active_admins: 3,
        active_employees: 8,
        active_services: 9999,
        monthly_bookings: 1000,
      },
      {
        active_admins: 3,
        active_employees: 1,
        active_services: 1,
        monthly_bookings: 2,
      },
    );

    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'USAGE_THRESHOLD', subject: 'Bukky: consumo al 100%' }),
    );
  });
});
