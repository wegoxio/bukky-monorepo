import { PaymentMethod } from '../src/payment-methods/payment-method.entity';
import { Booking } from '../src/bookings/entities/booking.entity';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { createHash, randomUUID } from 'crypto';
import { AppModule } from '../src/app.module';
import { TenantService } from '../src/tenant/tenant.service';
import { User } from '../src/users/entities/user.entity';
import { UserService } from '../src/users/user.service';
import { Tenant } from '../src/tenant/entities/tenant.entity';
import { Employee } from '../src/employees/entities/employee.entity';
import { Location } from '../src/locations/entities/location.entity';
import { Service } from '../src/services/entity/service.entity';
import { UserAccessToken } from '../src/auth/entities/user-access-token.entity';
import { BusinessSetupService } from '../src/tenant/business-setup.service';
const describeDb = process.env.RUN_DB_INTEGRATION === 'true' ? describe : describe.skip;
const hours = Array.from({ length: 7 }, (_, day_of_week) => ({
  day_of_week,
  is_open: true,
  intervals: [{ start: '08:00', end: '20:00' }],
}));
describeDb('Mandatory business setup (HTTP and PostgreSQL)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: User;
  beforeAll(async () => {
    if (
      process.env.DB_NAME !== 'bukky_e2e' ||
      process.env.E2E_DATABASE_CONFIRMATION !== 'bukky-e2e'
    )
      throw Error('Isolated database required');
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }),
    );
    await app.init();
    db = app.get(DataSource);
    admin = await db.getRepository(User).findOneByOrFail({ email: 'admin@bukky.test' });
  });
  afterAll(async () => {
    if (app) await app.close();
  });
  async function activate(user: User) {
    const token = randomUUID() + randomUUID();
    await db.getRepository(UserAccessToken).save(
      db.getRepository(UserAccessToken).create({
        user_id: user.id,
        type: 'TENANT_ADMIN_INVITATION',
        email_snapshot: user.email,
        token_hash: createHash('sha256').update(token).digest('hex'),
        expires_at: new Date(Date.now() + 3600000),
      }),
    );
    const response = await request(app.getHttpServer())
      .post('/api/auth/tenant-admin/onboarding/complete')
      .send({ token, name: user.name, password: 'BukkyE2E123!' })
      .expect(201);
    const body = response.body as { access_token: string };
    expect(body.access_token).toBeTruthy();
    expect(response.headers['set-cookie']).toBeTruthy();
    return body.access_token;
  }
  for (const mode of ['SOLO_PROVIDER', 'TEAM'] as const)
    it(`${mode}: activation, resumable setup, enforced steps and real public booking`, async () => {
      const suffix = randomUUID();
      const tenant = await app.get(TenantService).create(
        {
          name: 'Guided ' + mode,
          slug: 'guided-' + suffix,
          operating_model: mode,
          owner_name: 'Owner',
          owner_email: suffix + '@bukky.test',
        },
        { sub: admin.id, role: 'SUPER_ADMIN', tenant_id: null },
      );
      const user =
        mode === 'SOLO_PROVIDER'
          ? await db.getRepository(User).findOneByOrFail({ id: tenant.primary_owner_user_id! })
          : await db.getRepository(User).save(
              db.getRepository(User).create({
                tenant_id: tenant.id,
                name: 'Team admin',
                email: suffix + '@bukky.test',
                role: 'TENANT_ADMIN',
                is_active: true,
                password_hash: null,
              }),
            );
      const token = await activate(user);
      const admins = await app.get(UserService).findTenantAdmins({ q: user.email });
      expect(admins.data[0].access_state).toBe('ACTIVE');
      expect(admins.data[0].tenant?.setup_required).toBe(true);
      expect(admins.data[0].tenant?.setup_completed_at).toBeNull();
      const auth = 'Bearer ' + token;
      const http = app.getHttpServer();
      await request(http)
        .post('/api/business-setup/complete')
        .set('Authorization', auth)
        .expect(409);
      await request(http)
        .post('/api/employees')
        .set('Authorization', auth)
        .send({ name: 'Bypass', email: 'bypass@bukky.test' })
        .expect(403);
      await request(http).get(`/api/public/tenants/${tenant.slug}/bookings/locations`).expect(403);
      const body = {
        name: 'Primera sede',
        address_line: 'Dirección de prueba',
        latitude: 40.4,
        longitude: -3.7,
        timezone: 'Europe/Madrid',
      };
      const results = await Promise.all([
        request(http).put('/api/business-setup/address').set('Authorization', auth).send(body),
        request(http).put('/api/business-setup/address').set('Authorization', auth).send(body),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(await db.getRepository(Location).countBy({ tenant_id: tenant.id })).toBe(1);
      const progress = await request(http)
        .get('/api/business-setup')
        .set('Authorization', auth)
        .expect(200);
      expect((progress.body as { location: unknown }).location).toBeTruthy();
      expect(
        (await db.getRepository(Location).findOneByOrFail({ tenant_id: tenant.id })).business_hours,
      ).toEqual([]);
      await request(http)
        .post('/api/business-setup/complete')
        .set('Authorization', auth)
        .expect(409);
      await request(http)
        .put('/api/business-setup/opening')
        .set('Authorization', auth)
        .send({ business_hours: [] })
        .expect(400);
      await request(http)
        .put('/api/business-setup/opening')
        .set('Authorization', auth)
        .send({ business_hours: hours })
        .expect(200);
      if (mode === 'TEAM')
        await request(http)
          .put('/api/business-setup/professional')
          .set('Authorization', auth)
          .send({
            myself: false,
            name: 'Profesional del equipo',
            email: 'staff-' + suffix + '@bukky.test',
          })
          .expect(200);
      expect(await db.getRepository(Employee).countBy({ tenant_id: tenant.id })).toBe(1);
      const methodsResponse = await request(http)
        .get('/api/payment-methods')
        .set('Authorization', auth)
        .expect(200);
      const methods = methodsResponse.body as PaymentMethod[];
      expect(methods.map((m) => m.code).sort()).toEqual([
        'CASH',
        'INSURANCE',
        'PAGO_MOVIL',
        'TRANSFER',
        'ZELLE',
      ]);
      const insurance = methods.find((m) => m.code === 'INSURANCE')!;
      const cash = methods.find((m) => m.code === 'CASH')!;
      const configured = await request(http)
        .put('/api/payment-methods/' + insurance.id)
        .set('Authorization', auth)
        .send({
          ...insurance,
          is_active: true,
          fields: [{ label: 'Teléfono', value: '123456789' }],
          options: [
            {
              name: 'Seguro A',
              is_active: true,
              fields: [],
              instructions: 'Presentar autorización',
              conditions: 'Revisión previa',
              image_url: null,
            },
          ],
        })
        .expect(200);
      const insurer = configured.body as PaymentMethod;
      const service = {
        payment_prices: [{ currency: 'USD', price: '25' }],
        payment_rates: [
          { method_id: cash.id, option_id: null, currency: 'USD', price: null },
          {
            method_id: insurer.id,
            option_id: insurer.options[0].id,
            currency: 'USD',
            price: '32.50',
          },
        ],
        name: 'Primera consulta',
        duration_minutes: 30,
        price: 25,
        currency: 'USD',
      };
      const details = await request(http)
        .put('/api/business-setup/service')
        .set('Authorization', auth)
        .send({ ...service, details_only: true })
        .expect(200);
      expect((details.body as { pricing_saved: boolean }).pricing_saved).toBe(false);
      expect((details.body as { payment_methods_saved: boolean }).payment_methods_saved).toBe(
        false,
      );
      await request(http)
        .put('/api/business-setup/schedule')
        .set('Authorization', auth)
        .send({ business_hours: hours })
        .expect(200);
      await request(http)
        .post('/api/business-setup/complete')
        .set('Authorization', auth)
        .expect(409);
      const methodsStep = await request(http)
        .put('/api/business-setup/payment-methods')
        .set('Authorization', auth)
        .send({})
        .expect(200);
      expect((methodsStep.body as { payment_methods_saved: boolean }).payment_methods_saved).toBe(
        true,
      );
      expect((methodsStep.body as { pricing_saved: boolean }).pricing_saved).toBe(false);
      await request(http)
        .post('/api/business-setup/complete')
        .set('Authorization', auth)
        .expect(409);
      await request(http)
        .put('/api/business-setup/service')
        .set('Authorization', auth)
        .send(service)
        .expect(200);
      await request(http)
        .put('/api/business-setup/service')
        .set('Authorization', auth)
        .send(service)
        .expect(200);
      expect(await db.getRepository(Service).countBy({ tenant_id: tenant.id })).toBe(1);
      await request(http)
        .put('/api/business-setup/schedule')
        .set('Authorization', auth)
        .send({
          business_hours: [
            { day_of_week: 1, is_open: true, intervals: [{ start: '05:00', end: '06:00' }] },
          ],
        })
        .expect(400);
      await request(http)
        .put('/api/business-setup/schedule')
        .set('Authorization', auth)
        .send({ business_hours: hours })
        .expect(200);
      const preview = await request(http)
        .get('/api/business-setup/preview')
        .set('Authorization', auth)
        .expect(200);
      const slots = (preview.body as { slots: Array<{ start_at_utc: string }> }).slots;
      expect(slots.length).toBeGreaterThan(0);
      expect(
        (await app.get(TenantService).findBusinessOverview(tenant.id)).public_booking.enabled,
      ).toBe(false);
      await request(http)
        .post('/api/business-setup/complete')
        .set('Authorization', auth)
        .expect(201);
      const complete = await request(http)
        .get('/api/business-setup')
        .set('Authorization', auth)
        .expect(200);
      expect((complete.body as { required: boolean }).required).toBe(false);
      expect(
        (await app.get(TenantService).findBusinessOverview(tenant.id)).public_booking.enabled,
      ).toBe(true);
      await request(http)
        .post('/api/business-setup/complete')
        .set('Authorization', auth)
        .expect(201);
      const stored = await db.getRepository(Tenant).findOneByOrFail({ id: tenant.id });
      const s = stored.setup_data!;
      const booked = await request(http)
        .post(`/api/public/tenants/${tenant.slug}/bookings`)
        .set('Idempotency-Key', randomUUID())
        .send({
          location_id: s.location_id,
          employee_id: s.employee_id,
          service_ids: [s.service_id],
          start_at_utc: slots[0].start_at_utc,
          payment_method_id: insurer.id,
          payment_option_id: insurer.options[0].id,
          payment_currency: 'USD',
          expected_unit_price: '32.50',
          customer_name: 'Cliente real de prueba',
          customer_email: 'customer-' + suffix + '@bukky.test',
        })
        .expect(201);
      const booking = booked.body as Booking;
      expect(booking.status).toBe('PENDING');
      expect(booking.total_price).toBe('32.50');
      expect(booking.payment_snapshot?.option_name).toBe('Seguro A');
      const manualPayload = {
        location_id: s.location_id,
        employee_id: s.employee_id,
        service_ids: [s.service_id],
        start_at_utc: slots[1].start_at_utc,
        customer_name: 'Manual',
        payment_method_id: insurer.id,
        payment_option_id: insurer.options[0].id,
        payment_currency: 'USD',
        expected_unit_price: '30',
      };
      await request(http)
        .post('/api/bookings/manual')
        .set('Authorization', auth)
        .send(manualPayload)
        .expect(409);
      const manual = await request(http)
        .post('/api/bookings/manual')
        .set('Authorization', auth)
        .send({ ...manualPayload, expected_unit_price: '32.50', status: 'CONFIRMED' })
        .expect(201);
      expect((manual.body as Booking).status).toBe('PENDING');
      await request(http)
        .put('/api/payment-methods/' + insurer.id)
        .set('Authorization', auth)
        .send({ ...insurer, name: 'Seguro renombrado', is_active: false })
        .expect(200);
      const persisted = await db.getRepository(Booking).findOneByOrFail({ id: booking.id });
      expect(persisted.payment_snapshot?.method_name).toBe('Seguro médico');
      expect(persisted.items[0].unit_price_snapshot).toBe('32.50');
      await request(http)
        .patch('/api/bookings/' + booking.id + '/reschedule')
        .set('Authorization', auth)
        .send({ start_at_utc: slots[2].start_at_utc })
        .expect(200);
      const moved = await db.getRepository(Booking).findOneByOrFail({ id: booking.id });
      expect(moved.payment_snapshot).toEqual(persisted.payment_snapshot);
      expect(moved.total_price).toBe('32.50');
      await request(http)
        .put('/api/business-setup/service')
        .set('Authorization', auth)
        .send(service)
        .expect(409);
      const auxiliary = await db.getRepository(User).save(
        db.getRepository(User).create({
          tenant_id: tenant.id,
          name: 'Auxiliar',
          email: 'aux-' + suffix + '@bukky.test',
          role: 'TENANT_ADMIN',
          is_active: true,
          password_hash: null,
        }),
      );
      const auxiliaryToken = await activate(auxiliary);
      const auxiliaryState = await request(http)
        .get('/api/business-setup')
        .set('Authorization', 'Bearer ' + auxiliaryToken)
        .expect(200);
      expect((auxiliaryState.body as { required: boolean }).required).toBe(false);
    }, 60000);
  it('refuses completion without commercial coverage and preserves progress', async () => {
    const tenant = await app
      .get(TenantService)
      .create(
        { name: 'Sin cobertura', slug: 'no-coverage-' + randomUUID(), initial_plan_id: null },
        { sub: admin.id, role: 'SUPER_ADMIN', tenant_id: null },
      );
    await expect(
      app
        .get(BusinessSetupService)
        .finish({ sub: admin.id, role: 'TENANT_ADMIN', tenant_id: tenant.id }),
    ).rejects.toThrow('Regulariza');
    expect(
      (await db.getRepository(Tenant).findOneByOrFail({ id: tenant.id })).setup_completed_at,
    ).toBeNull();
  });
});
