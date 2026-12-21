import * as argon2 from 'argon2';
import { seedGuidedSetup } from './guided-setup.fixture';
import { AppDataSource } from '../data-source';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { User } from '../../users/entities/user.entity';
import { BillingAccount } from '../../billing/entities/billing-account.entity';
import { BillingPlan } from '../../billing/entities/plan.entity';
import { BillingSubscription } from '../../billing/entities/subscription.entity';
import { Location } from '../../locations/entities/location.entity';
import { Service } from '../../services/entity/service.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { EmployeeScheduleRule } from '../../bookings/entities/employee-schedule-rule.entity';

const TENANT_ID = '00000000-0000-4000-8000-000000000101';
const ACCOUNT_ID = '00000000-0000-4000-8000-000000000102';
const SUBSCRIPTION_ID = '00000000-0000-4000-8000-000000000103';
const LOCATION_ID = '00000000-0000-4000-8000-000000000104';
const SERVICE_ID = '00000000-0000-4000-8000-000000000105';
const EMPLOYEE_ID = '00000000-0000-4000-8000-000000000106';

function assertSafeEnvironment() {
  if (
    process.env.NODE_ENV !== 'test' ||
    process.env.E2E_DATABASE_CONFIRMATION !== 'bukky-e2e' ||
    process.env.DB_NAME !== 'bukky_e2e'
  ) {
    throw new Error(
      'Seed E2E bloqueado: requiere NODE_ENV=test, DB_NAME=bukky_e2e y E2E_DATABASE_CONFIRMATION=bukky-e2e.',
    );
  }
}

async function main() {
  assertSafeEnvironment();
  await AppDataSource.initialize();

  try {
    await AppDataSource.transaction(async (manager) => {
      const tenantRepo = manager.getRepository(Tenant);
      const userRepo = manager.getRepository(User);
      const accountRepo = manager.getRepository(BillingAccount);
      const planRepo = manager.getRepository(BillingPlan);
      const subscriptionRepo = manager.getRepository(BillingSubscription);
      const locationRepo = manager.getRepository(Location);
      const serviceRepo = manager.getRepository(Service);
      const employeeRepo = manager.getRepository(Employee);
      const scheduleRepo = manager.getRepository(EmployeeScheduleRule);

      const tenant = tenantRepo.create({
        id: TENANT_ID,
        name: 'Salón E2E',
        setup_required: false,
        slug: process.env.E2E_TENANT_SLUG ?? 'e2e-salon',
        is_active: true,
        address_line: 'Entorno aislado de pruebas',
        city: 'Caracas',
        state: 'Distrito Capital',
        country: 'VE',
        postal_code: null,
        phone: '+580000000000',
        public_email: process.env.E2E_TENANT_EMAIL ?? 'owner@bukky.e2e',
      });
      await tenantRepo.save(tenant);

      await locationRepo.save(
        locationRepo.create({
          id: LOCATION_ID,
          tenant_id: TENANT_ID,
          name: 'Sede principal E2E',
          slug: 'principal',
          status: 'ACTIVE',
          is_primary: true,
          is_active: true,
          is_public: true,
          address_line: 'Avenida Francisco de Miranda, Caracas',
          city: 'Caracas',
          state: 'Distrito Capital',
          country: 'Venezuela',
          postal_code: '1060',
          latitude: '10.4969000',
          longitude: '-66.8538000',
          timezone: 'America/Caracas',
          phone: '+580000000000',
          whatsapp: null,
          email: 'principal@bukky.e2e',
          arrival_instructions: 'Presentarse en recepción.',
          business_hours: Array.from({ length: 7 }, (_, day) => ({
            day_of_week: day,
            is_open: day > 0 && day < 6,
            intervals: day > 0 && day < 6 ? [{ start: '08:00', end: '18:00' }] : [],
          })),
        }),
      );

      const employee = await employeeRepo.save(
        employeeRepo.create({
          id: EMPLOYEE_ID,
          tenant_id: TENANT_ID,
          name: 'Profesional E2E',
          email: 'professional@bukky.e2e',
          schedule_timezone: 'America/Caracas',
          slot_interval_minutes: 30,
          is_active: true,
        }),
      );
      const service = await serviceRepo.save(
        serviceRepo.create({
          id: SERVICE_ID,
          tenant_id: TENANT_ID,
          name: 'Consulta E2E',
          description: 'Servicio determinista para validar reservas multi-sucursal.',
          instructions: 'Llegar diez minutos antes.',
          icon_name: 'brain',
          duration_minutes: 30,
          buffer_before_minutes: 0,
          buffer_after_minutes: 0,
          capacity: 1,
          min_capacity: 1,
          max_capacity: 1,
          min_party_size: 1,
          max_party_size: 1,
          slot_capacity: 1,
          pricing_model: 'FLAT',
          price: '25.00',
          currency: 'USD',
          is_active: true,
          sort_order: 1,
          requires_confirmation: false,
          min_notice_minutes: 0,
          booking_window_days: 90,
          employees: [employee],
        }),
      );
      await manager.query(
        `INSERT INTO service_locations(service_id, location_id, is_active) VALUES ($1,$2,true)`,
        [service.id, LOCATION_ID],
      );
      await manager.query(
        `INSERT INTO employee_locations(employee_id, location_id, is_primary, is_active) VALUES ($1,$2,true,true)`,
        [employee.id, LOCATION_ID],
      );
      await scheduleRepo.save(
        [1, 2, 3, 4, 5].map((day) =>
          scheduleRepo.create({
            tenant_id: TENANT_ID,
            employee_id: EMPLOYEE_ID,
            location_id: LOCATION_ID,
            day_of_week: day,
            start_time_local: '08:00',
            end_time_local: '18:00',
            is_active: true,
          }),
        ),
      );

      const password = process.env.E2E_PASSWORD ?? 'BukkyE2E123!';
      const passwordHash = await argon2.hash(password);
      await userRepo.save([
        userRepo.create({
          name: 'Bukky E2E Admin',
          email: process.env.E2E_ADMIN_EMAIL ?? 'admin@bukky.test',
          password_hash: passwordHash,
          role: 'SUPER_ADMIN',
          tenant_id: null,
          is_active: true,
          email_verified_at: new Date(),
          onboarding_completed_at: new Date(),
        }),
        userRepo.create({
          name: 'Owner E2E',
          email: process.env.E2E_TENANT_EMAIL ?? 'owner@bukky.test',
          password_hash: passwordHash,
          role: 'TENANT_ADMIN',
          tenant_id: TENANT_ID,
          is_active: true,
          email_verified_at: new Date(),
          onboarding_completed_at: new Date(),
        }),
      ]);

      const trialPlan = await planRepo.findOneBy({ code: 'TRIAL_90' });
      if (!trialPlan) throw new Error('La migración no creó el plan TRIAL_90.');

      await accountRepo.save(
        accountRepo.create({
          id: ACCOUNT_ID,
          tenant_id: TENANT_ID,
          billing_email: tenant.public_email,
          legal_name: tenant.name,
          tax_id: null,
          country_code: 'VE',
          currency: 'USD',
          timezone: 'America/Caracas',
          status: 'TRIAL',
        }),
      );

      const startsAt = new Date();
      const endsAt = new Date(startsAt);
      endsAt.setUTCDate(endsAt.getUTCDate() + Math.max(1, trialPlan.trial_days));
      await subscriptionRepo.save(
        subscriptionRepo.create({
          id: SUBSCRIPTION_ID,
          billing_account_id: ACCOUNT_ID,
          plan_id: trialPlan.id,
          plan_price_id: null,
          status: 'TRIALING',
          current_period_start: startsAt,
          current_period_end: endsAt,
          trial_end_at: endsAt,
          grace_end_at: null,
          cancel_at_period_end: false,
          canceled_at: null,
          limits_snapshot: {
            ...trialPlan.limits,
            locations: 10,
            active_admins: 10,
          },
          features_snapshot: trialPlan.features,
          assignment_source: 'E2E_SEED',
          assigned_by_user_id: null,
          assignment_reason: 'Datos deterministas para pruebas aisladas',
          pending_plan_id: null,
          pending_plan_price_id: null,
          pending_change_at: null,
          pending_change_reason: null,
          pending_change_by_user_id: null,
        }),
      );
    });

    const plan = await AppDataSource.getRepository(BillingPlan).findOneByOrFail({
      code: 'TRIAL_90',
    });
    await AppDataSource.transaction((m) => seedGuidedSetup(m, plan));
    console.log(`Seed E2E listo. Tenant: ${TENANT_ID}`);
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch(async (error) => {
  console.error('Seed E2E falló:', error instanceof Error ? error.message : error);
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  process.exit(1);
});
