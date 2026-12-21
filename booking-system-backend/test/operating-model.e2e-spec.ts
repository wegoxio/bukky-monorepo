import { randomUUID } from 'crypto';
import { AppDataSource as db } from '../src/database/data-source';
import { Tenant } from '../src/tenant/entities/tenant.entity';
import { TenantSetting } from '../src/tenant-settings/entities/tenant-setting.entity';
import { BillingAccount } from '../src/billing/entities/billing-account.entity';
import { Employee } from '../src/employees/entities/employee.entity';
import { User } from '../src/users/entities/user.entity';
import { Booking } from '../src/bookings/entities/booking.entity';
import { Location } from '../src/locations/entities/location.entity';
import { LocationsService } from '../src/locations/locations.service';
import { AuditLog } from '../src/audit/entities/audit-log.entity';
import { AuditService } from '../src/audit/audit.service';
import { TenantService } from '../src/tenant/tenant.service';
import { OperatingModelService } from '../src/tenant/operating-model.service';
import {
  assertEmployeeActivationAllowed,
  assertOwnerCanBeDisabled,
  lockTenantOperations,
} from '../src/common/operational-rules';

const describeDb = process.env.RUN_DB_INTEGRATION === 'true' ? describe : describe.skip;
describeDb('Operating models with PostgreSQL', () => {
  let tenants: TenantService;
  let models: OperatingModelService;
  const invitation = { issueTenantAdminInvitation: jest.fn().mockResolvedValue(undefined) };
  const billing = { getEntitlements: jest.fn().mockResolvedValue({ available: true }) };
  const actor = { sub: '', role: 'SUPER_ADMIN' as const, tenant_id: null };
  async function create() {
    const suffix = randomUUID();
    return tenants.create(
      {
        name: 'Individual test',
        slug: `solo-${suffix}`,
        operating_model: 'SOLO_PROVIDER',
        owner_name: 'Owner',
        owner_email: `${suffix}@bukky.test`,
      },
      actor,
    );
  }
  beforeAll(async () => {
    if (
      process.env.E2E_DATABASE_CONFIRMATION !== 'bukky-e2e' ||
      process.env.DB_NAME !== 'bukky_e2e'
    )
      throw new Error('Requires isolated E2E database');
    await db.initialize();
    actor.sub = (await db.getRepository(User).findOneByOrFail({ email: 'admin@bukky.test' })).id;
    const audit = new AuditService(db.getRepository(AuditLog));
    tenants = new TenantService(
      db.getRepository(Tenant),
      db.getRepository(TenantSetting),
      db.getRepository(BillingAccount),
      db,
      audit,
      invitation as never,
    );
    models = new OperatingModelService(db, billing as never, audit);
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
  });
  beforeEach(() => {
    invitation.issueTenantAdminInvitation.mockResolvedValue(undefined);
    billing.getEntitlements.mockResolvedValue({ available: true });
  });

  it('creates owner and sole professional atomically and preserves them after delivery failure', async () => {
    invitation.issueTenantAdminInvitation.mockRejectedValueOnce(new Error('mail unavailable'));
    const tenant = await create();
    expect(tenant.invitation_status).toBe('FAILED');
    const employees = await db.getRepository(Employee).findBy({ tenant_id: tenant.id });
    expect(employees).toHaveLength(1);
    expect(employees[0].owner_user_id).toBe(tenant.primary_owner_user_id);
    const owner = await db
      .getRepository(User)
      .findOneByOrFail({ id: tenant.primary_owner_user_id! });
    expect(owner.role).toBe('TENANT_ADMIN');
    expect(owner.password_hash).toBeNull();
    const slug = `rollback-${randomUUID()}`;
    await expect(
      tenants.create(
        {
          name: 'Invalid',
          slug,
          operating_model: 'SOLO_PROVIDER',
          initial_plan_id: null,
          owner_name: 'Owner',
          owner_email: `${randomUUID()}@bukky.test`,
        },
        actor,
      ),
    ).rejects.toThrow();
    expect(await db.getRepository(Tenant).findOneBy({ slug })).toBeNull();
  });

  it('enforces owner and single professional constraints even through direct writes', async () => {
    const tenant = await create();
    const employee = await db.getRepository(Employee).findOneByOrFail({ tenant_id: tenant.id });
    await expect(
      db.getRepository(Employee).update(employee.id, { is_active: false }),
    ).rejects.toThrow();
    await expect(
      db.getRepository(User).update(tenant.primary_owner_user_id!, { is_active: false }),
    ).rejects.toThrow();
    await expect(
      db.getRepository(Employee).save(
        db.getRepository(Employee).create({
          tenant_id: tenant.id,
          name: 'Second',
          email: `${randomUUID()}@bukky.test`,
          is_active: true,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      db.transaction((m) => assertEmployeeActivationAllowed(m, tenant.id)),
    ).rejects.toThrow('equipo');
    await expect(
      db.transaction((m) => assertOwnerCanBeDisabled(m, tenant.id, tenant.primary_owner_user_id!)),
    ).rejects.toThrow('propietario');
    const other = await create();
    await expect(
      models.change(
        tenant.id,
        {
          operating_model: 'SOLO_PROVIDER',
          employee_id: employee.id,
          primary_owner_user_id: other.primary_owner_user_id!,
          reason: 'Wrong tenant',
        },
        actor,
      ),
    ).rejects.toThrow('este negocio');
  });

  it('converts both ways without renewing the subscription or replacing the professional', async () => {
    const tenant = await create();
    const employee = await db.getRepository(Employee).findOneByOrFail({ tenant_id: tenant.id });
    const before = await db.query<unknown[]>(
      'SELECT s.* FROM billing_subscriptions s JOIN billing_accounts a ON a.id=s.billing_account_id WHERE a.tenant_id=$1',
      [tenant.id],
    );
    const dto = {
      primary_owner_user_id: tenant.primary_owner_user_id!,
      employee_id: employee.id,
      reason: 'Explicit conversion',
    };
    await models.change(tenant.id, { ...dto, operating_model: 'TEAM' }, actor);
    await db.transaction(async (m) => {
      await lockTenantOperations(m, tenant.id);
      await assertEmployeeActivationAllowed(m, tenant.id);
    });
    await models.change(tenant.id, { ...dto, operating_model: 'SOLO_PROVIDER' }, actor);
    const after = await db.query<unknown[]>(
      'SELECT s.* FROM billing_subscriptions s JOIN billing_accounts a ON a.id=s.billing_account_id WHERE a.tenant_id=$1',
      [tenant.id],
    );
    expect(after).toEqual(before);
    expect(
      (await db.getRepository(Employee).findBy({ tenant_id: tenant.id })).map((e) => e.id),
    ).toEqual([employee.id]);
    billing.getEntitlements.mockResolvedValueOnce({ available: false });
    await expect(
      models.change(tenant.id, { ...dto, operating_model: 'TEAM' }, actor),
    ).rejects.toThrow('regulariza');
  });

  it('assigns the sole professional to a new location without inventing working hours', async () => {
    const tenant = await create();
    const employee = await db.getRepository(Employee).findOneByOrFail({ tenant_id: tenant.id });
    const locations = new LocationsService(
      db.getRepository(Location),
      db,
      new AuditService(db.getRepository(AuditLog)),
      billing as never,
    );
    const location = await locations.create(
      {
        name: 'Sede individual',
        address_line: 'Dirección de prueba',
        latitude: 0,
        longitude: 0,
        timezone: 'UTC',
        business_hours: Array.from({ length: 7 }, (_, day_of_week) => ({
          day_of_week,
          is_open: false,
          intervals: [],
        })),
      },
      actor,
      tenant.id,
    );
    const assignments = await db.query<Array<{ employee_id: string; is_active: boolean }>>(
      'SELECT employee_id,is_active FROM employee_locations WHERE location_id=$1',
      [location.id],
    );
    expect(assignments).toEqual([{ employee_id: employee.id, is_active: true }]);
    const schedules = await db.query<unknown[]>(
      'SELECT id FROM employee_schedule_rules WHERE employee_id=$1',
      [employee.id],
    );
    expect(schedules).toHaveLength(0);
  });

  it('serializes conversion against activating a second professional', async () => {
    const tenant = await create();
    const employee = await db.getRepository(Employee).findOneByOrFail({ tenant_id: tenant.id });
    const dto = {
      primary_owner_user_id: tenant.primary_owner_user_id!,
      employee_id: employee.id,
      reason: 'Concurrency test',
    };
    await models.change(tenant.id, { ...dto, operating_model: 'TEAM' }, actor);
    const results = await Promise.allSettled([
      models.change(tenant.id, { ...dto, operating_model: 'SOLO_PROVIDER' }, actor),
      db.transaction(async (manager) => {
        await lockTenantOperations(manager, tenant.id);
        await assertEmployeeActivationAllowed(manager, tenant.id);
        await manager.getRepository(Employee).save(
          manager.create(Employee, {
            tenant_id: tenant.id,
            name: 'Concurrent',
            email: `${randomUUID()}@bukky.test`,
            is_active: true,
          }),
        );
      }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const current = await db.getRepository(Tenant).findOneByOrFail({ id: tenant.id });
    expect(
      await db.getRepository(Employee).countBy({ tenant_id: tenant.id, is_active: true }),
    ).toBe(current.operating_model === 'SOLO_PROVIDER' ? 1 : 2);
  });

  it('protects future appointments of inactive professionals without deleting history', async () => {
    const tenant = await create();
    const employee = await db.getRepository(Employee).findOneByOrFail({ tenant_id: tenant.id });
    const dto = {
      primary_owner_user_id: tenant.primary_owner_user_id!,
      employee_id: employee.id,
      reason: 'Historical compatibility',
    };
    await models.change(tenant.id, { ...dto, operating_model: 'TEAM' }, actor);
    const other = await db.getRepository(Employee).save(
      db.getRepository(Employee).create({
        tenant_id: tenant.id,
        name: 'Historical',
        email: `${randomUUID()}@bukky.test`,
        is_active: false,
      }),
    );
    const location = await db.getRepository(Location).save(
      db.getRepository(Location).create({
        tenant_id: tenant.id,
        name: 'Test',
        slug: 'test',
        address_line: 'Test',
        latitude: '0',
        longitude: '0',
        timezone: 'UTC',
      }),
    );
    const start = new Date(Date.now() + 86400000);
    const end = new Date(start.getTime() + 3600000);
    const booking = await db.getRepository(Booking).save(
      db.getRepository(Booking).create({
        tenant_id: tenant.id,
        location_id: location.id,
        employee_id: other.id,
        start_at_utc: start,
        end_at_utc: end,
        busy_start_at_utc: start,
        busy_end_at_utc: end,
        status: 'CONFIRMED',
        total_duration_minutes: 60,
        total_price: '25.00',
        customer_name: 'Customer',
      }),
    );
    await expect(
      models.change(tenant.id, { ...dto, operating_model: 'SOLO_PROVIDER' }, actor),
    ).rejects.toThrow('citas futuras');
    await db.getRepository(Booking).update(booking.id, { status: 'CANCELLED' });
    await models.change(tenant.id, { ...dto, operating_model: 'SOLO_PROVIDER' }, actor);
    expect(await db.getRepository(Booking).findOneBy({ id: booking.id })).toMatchObject({
      employee_id: other.id,
      total_price: '25.00',
      status: 'CANCELLED',
    });
  });

  it('rejects conversion with extra active professionals and blocks auxiliary administrators', async () => {
    const tenant = await create();
    const employee = await db.getRepository(Employee).findOneByOrFail({ tenant_id: tenant.id });
    const dto = {
      primary_owner_user_id: tenant.primary_owner_user_id!,
      employee_id: employee.id,
      reason: 'Explicit conversion',
    };
    await models.change(tenant.id, { ...dto, operating_model: 'TEAM' }, actor);
    await db.getRepository(Employee).save(
      db.getRepository(Employee).create({
        tenant_id: tenant.id,
        name: 'Second',
        email: `${randomUUID()}@bukky.test`,
        is_active: true,
      }),
    );
    await expect(
      models.change(tenant.id, { ...dto, operating_model: 'SOLO_PROVIDER' }, actor),
    ).rejects.toThrow('otros profesionales');
    await expect(
      models.change(
        tenant.id,
        { ...dto, operating_model: 'TEAM' },
        { sub: randomUUID(), role: 'TENANT_ADMIN', tenant_id: tenant.id },
      ),
    ).rejects.toThrow('Solo el propietario');
  });
});
