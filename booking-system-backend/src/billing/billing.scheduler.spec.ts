import { BillingScheduler } from './billing.scheduler';

describe('BillingScheduler', () => {
  const billing = {
    processLifecycleBatch: jest.fn(),
    dispatchBillingNotifications: jest.fn(),
  };
  const config = { get: jest.fn() };
  const registry = {
    addCronJob: jest.fn(),
    doesExist: jest.fn(),
    getCronJob: jest.fn(),
    deleteCronJob: jest.fn(),
  };
  const lock = { runWithLock: jest.fn() };
  let scheduler: BillingScheduler;

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockImplementation((key: string, fallback: unknown) => {
      const values: Record<string, unknown> = {
        APP_ROLE: 'all',
        BILLING_SCHEDULER_ENABLED: true,
        BILLING_LIFECYCLE_CRON: '0 15 * * * *',
        BILLING_TIMEZONE: 'America/Caracas',
      };
      return values[key] ?? fallback;
    });
    lock.runWithLock.mockImplementation(async (_key: string, work: () => Promise<void>) => {
      await work();
      return true;
    });
    scheduler = new BillingScheduler(
      billing as never,
      config as never,
      registry as never,
      lock as never,
    );
  });

  it('registers one lifecycle job outside the api-only role', () => {
    scheduler.onModuleInit();
    expect(registry.addCronJob).toHaveBeenCalledWith('billing-lifecycle', expect.anything());
    const calls = registry.addCronJob.mock.calls as Array<[string, { stop: () => void }]>;
    const job = calls[0][1];
    registry.doesExist.mockReturnValue(true);
    registry.getCronJob.mockReturnValue(job);
    scheduler.onModuleDestroy();
  });

  it('does not register on api-only processes', () => {
    config.get.mockImplementation((key: string, fallback: unknown) =>
      key === 'APP_ROLE' ? 'api' : fallback,
    );
    scheduler.onModuleInit();
    expect(registry.addCronJob).not.toHaveBeenCalled();
  });

  it('serializes lifecycle work and dispatches queued notifications', async () => {
    await scheduler.run();
    expect(lock.runWithLock).toHaveBeenCalledWith('bukky:billing:lifecycle', expect.any(Function));
    expect(billing.processLifecycleBatch).toHaveBeenCalledTimes(1);
    expect(billing.dispatchBillingNotifications).toHaveBeenCalledTimes(1);
  });
});
