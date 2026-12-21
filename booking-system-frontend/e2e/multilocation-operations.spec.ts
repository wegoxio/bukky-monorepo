import { expect, test } from '@playwright/test';
import { apiLogin, bearer, expectApiError, login } from './helpers';

const adminEmail = process.env.E2E_ADMIN_EMAIL || '';
const adminPassword = process.env.E2E_ADMIN_PASSWORD || '';
const tenantEmail = process.env.E2E_TENANT_EMAIL || '';
const tenantPassword = process.env.E2E_TENANT_PASSWORD || '';
const seededTenantId = process.env.E2E_BILLING_TENANT_ID || '';

type Entity = { id: string; name: string };

const businessHours = Array.from({ length: 7 }, (_, day) => ({
  day_of_week: day,
  is_open: day >= 1 && day <= 5,
  intervals: day >= 1 && day <= 5 ? [{ start: '09:00', end: '18:00' }] : [],
}));

test.describe('operación multi-sucursal de extremo a extremo', () => {
  test.describe.configure({ retries: 0 });

  test.beforeEach(({}, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium-desktop',
      'El escenario mutante se ejecuta una sola vez; la cobertura responsive vive en critical-flows.',
    );
    test.skip(
      !adminEmail || !adminPassword || !tenantEmail || !tenantPassword || !seededTenantId,
      'El stack E2E debe exponer las credenciales deterministas.',
    );
  });

  test('provisiona el equipo y protege asignaciones, agendas, reservas y tenants', async ({
    request,
    page,
  }) => {
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    const adminToken = await apiLogin(request, adminEmail, adminPassword);
    const tenantToken = await apiLogin(request, tenantEmail, tenantPassword);
    const adminHeaders = bearer(adminToken);
    const tenantHeaders = bearer(tenantToken);
    let provisionedTenantId: string;

    await test.step('el superadministrador crea un administrador para el negocio', async () => {
      const tenantResponse = await request.post('/api/tenant', {
        headers: adminHeaders,
        data: {
          name: `Negocio provisionado ${suffix}`,
          slug: `negocio-provisionado-${suffix}`.toLowerCase(),
          start_with_trial: true,
        },
      });
      expect(tenantResponse.status(), await tenantResponse.text()).toBe(201);
      const tenant = (await tenantResponse.json()) as { id: string };
      provisionedTenantId = tenant.id;

      const response = await request.post('/api/users/tenant-admins', {
        headers: adminHeaders,
        data: {
          name: `Administradora E2E ${suffix}`,
          email: `admin-${suffix}@bukky.test`,
          tenant_id: provisionedTenantId,
        },
      });
      expect(response.status(), await response.text()).toBe(201);
      const created = (await response.json()) as { tenant_id: string; role: string; email: string };
      expect(created).toMatchObject({ tenant_id: provisionedTenantId, role: 'TENANT_ADMIN' });
    });

    await test.step('prepara un plan multisucursal para el negocio operativo', async () => {
      const plansResponse = await request.get('/api/billing/plans', { headers: adminHeaders });
      expect(plansResponse.ok(), await plansResponse.text()).toBeTruthy();
      const plans = (await plansResponse.json()) as Array<{
        id: string;
        code: string;
        is_active: boolean;
        limits: { locations?: number };
      }>;
      const multiLocationPlan = plans
        .filter((plan) => plan.is_active && plan.code !== 'TRIAL_90')
        .sort((left, right) => (left.limits.locations ?? 0) - (right.limits.locations ?? 0))
        .find((plan) => (plan.limits.locations ?? 0) >= 3);
      expect(
        multiLocationPlan,
        'El catálogo E2E necesita un plan con al menos 3 sucursales.',
      ).toBeTruthy();

      const assignResponse = await request.post(
        `/api/billing/tenants/${seededTenantId}/assign-plan`,
        {
          headers: adminHeaders,
          data: {
            plan_id: multiLocationPlan!.id,
            interval: 'MONTH',
            effective: 'IMMEDIATE',
            reason: 'Preparación aislada del escenario multi-sucursal E2E',
          },
        },
      );
      expect(assignResponse.status(), await assignResponse.text()).toBe(201);
    });

    let northBranch: Entity;
    let southBranch: Entity;
    let primaryBranch: Entity;
    await test.step('crea dos sucursales completas y conserva sus datos operativos', async () => {
      const currentLocations = await request.get('/api/locations', { headers: tenantHeaders });
      expect(currentLocations.ok(), await currentLocations.text()).toBeTruthy();
      const existing = (await currentLocations.json()) as Array<Entity & { is_primary: boolean }>;
      primaryBranch = existing.find((location) => location.is_primary)!;
      expect(primaryBranch).toBeTruthy();

      const createBranch = async (name: string, latitude: number, longitude: number) => {
        const response = await request.post('/api/locations', {
          headers: tenantHeaders,
          data: {
            name,
            address_line: `Avenida de pruebas ${name}`,
            city: 'Caracas',
            state: 'Distrito Capital',
            country: 'VE',
            latitude,
            longitude,
            timezone: 'America/Caracas',
            phone: '+58 212 5550000',
            whatsapp: '+58 412 5550000',
            arrival_instructions: 'Entrada identificada para pruebas E2E.',
            is_primary: false,
            is_active: true,
            is_public: true,
            business_hours: businessHours,
          },
        });
        expect(response.status(), await response.text()).toBe(201);
        return (await response.json()) as Entity;
      };
      northBranch = await createBranch(`Sucursal Norte ${suffix}`, 10.501, -66.901);
      southBranch = await createBranch(`Sucursal Sur ${suffix}`, 10.481, -66.881);
      expect(northBranch.id).not.toBe(southBranch.id);
    });

    let employee: Entity;
    await test.step('crea un profesional, inicialmente asignado solo a la sede principal', async () => {
      const response = await request.post('/api/employees', {
        headers: tenantHeaders,
        data: {
          name: `Profesional itinerante ${suffix}`,
          email: `profesional-${suffix}@bukky.test`,
          phone_country_iso2: 'VE',
          phone_national_number: '4125551234',
        },
      });
      expect(response.status(), await response.text()).toBe(201);
      employee = (await response.json()) as Entity;
    });

    let service: Entity;
    await test.step('crea un servicio explícitamente disponible en ambas sucursales', async () => {
      const response = await request.post('/api/services', {
        headers: tenantHeaders,
        data: {
          name: `Consulta multi-sede ${suffix}`,
          description: 'Servicio creado por el recorrido E2E multi-sucursal.',
          icon_name: 'brain',
          duration_minutes: 60,
          price: 30,
          currency: 'USD',
          employee_ids: [employee.id],
          location_ids: [primaryBranch.id, northBranch.id, southBranch.id],
        },
      });
      expect(response.status(), await response.text()).toBe(201);
      service = (await response.json()) as Entity;
      const detail = await request.get(`/api/services/${service.id}`, { headers: tenantHeaders });
      const body = (await detail.json()) as { location_ids: string[] };
      expect(body.location_ids.sort()).toEqual(
        [primaryBranch.id, northBranch.id, southBranch.id].sort(),
      );
    });

    await test.step('rechaza reservar en una sede donde el profesional todavía no está asignado', async () => {
      const response = await request.post('/api/bookings/manual', {
        headers: tenantHeaders,
        data: {
          location_id: northBranch.id,
          employee_id: employee.id,
          service_ids: [service.id],
          start_at_utc: '2030-01-07T10:00:00.000Z',
          customer_name: 'Cliente sin asignación',
          allow_overlap: true,
        },
      });
      await expectApiError(response, 400, /no est.+ asignado a esta sucursal/i);
    });

    await test.step('asigna el profesional y el servicio sin eliminar asignaciones existentes', async () => {
      for (const branch of [northBranch, southBranch]) {
        const response = await request.put(`/api/locations/${branch.id}/assignments`, {
          headers: tenantHeaders,
          data: { employee_ids: [employee.id], service_ids: [service.id] },
        });
        expect(response.ok(), await response.text()).toBeTruthy();
        const body = (await response.json()) as { employee_ids: string[]; service_ids: string[] };
        expect(body.employee_ids).toContain(employee.id);
        expect(body.service_ids).toContain(service.id);
      }
    });

    await test.step('guarda agendas contiguas entre sedes y rechaza el solapamiento físico', async () => {
      const saveSchedule = (locationId: string, start: string, end: string) =>
        request.put(`/api/bookings/employees/${employee.id}/schedule`, {
          headers: tenantHeaders,
          data: {
            location_id: locationId,
            schedule_timezone: 'America/Caracas',
            working_hours: [{ day_of_week: 1, start_time_local: start, end_time_local: end }],
            breaks: [],
          },
        });

      const first = await saveSchedule(northBranch.id, '09:00', '12:00');
      expect(first.ok(), await first.text()).toBeTruthy();
      const adjacent = await saveSchedule(southBranch.id, '12:00', '18:00');
      expect(adjacent.ok(), await adjacent.text()).toBeTruthy();

      const collision = await saveSchedule(southBranch.id, '11:30', '18:00');
      await expectApiError(collision, 409, /horario superpuesto.*Sucursal Norte/i);

      const persisted = await request.get(
        `/api/bookings/employees/${employee.id}/schedule?location_id=${southBranch.id}`,
        { headers: tenantHeaders },
      );
      const body = (await persisted.json()) as {
        working_hours: Array<{ start_time_local: string; end_time_local: string }>;
      };
      expect(body.working_hours[0].start_time_local).toMatch(/^12:00/);
      expect(body.working_hours[0].end_time_local).toMatch(/^18:00/);
    });

    await test.step('rechaza intervalos internos y descansos inválidos', async () => {
      const overlapping = await request.put(`/api/bookings/employees/${employee.id}/schedule`, {
        headers: tenantHeaders,
        data: {
          location_id: northBranch.id,
          schedule_timezone: 'America/Caracas',
          working_hours: [
            { day_of_week: 2, start_time_local: '09:00', end_time_local: '13:00' },
            { day_of_week: 2, start_time_local: '12:00', end_time_local: '17:00' },
          ],
        },
      });
      await expectApiError(overlapping, 400, /intervalos superpuestos/i);

      const outsideBreak = await request.put(`/api/bookings/employees/${employee.id}/schedule`, {
        headers: tenantHeaders,
        data: {
          location_id: northBranch.id,
          schedule_timezone: 'America/Caracas',
          working_hours: [{ day_of_week: 2, start_time_local: '09:00', end_time_local: '17:00' }],
          breaks: [{ day_of_week: 2, start_time_local: '17:00', end_time_local: '18:00' }],
        },
      });
      await expectApiError(outsideBreak, 400, /descanso.*horario laboral/i);
    });

    await test.step('crea una cita válida y bloquea una segunda cita simultánea', async () => {
      const payload = {
        location_id: northBranch.id,
        employee_id: employee.id,
        service_ids: [service.id],
        start_at_utc: '2030-01-07T14:00:00.000Z',
        customer_name: 'Cliente E2E',
        customer_email: `cliente-${suffix}@example.com`,
      };
      const first = await request.post('/api/bookings/manual', {
        headers: tenantHeaders,
        data: payload,
      });
      expect(first.status(), await first.text()).toBe(201);

      const collision = await request.post('/api/bookings/manual', {
        headers: tenantHeaders,
        data: { ...payload, customer_name: 'Cliente en conflicto' },
      });
      await expectApiError(collision, 409, /solapa con una cita activa/i);
    });

    await test.step('impide utilizar recursos pertenecientes a otro negocio', async () => {
      const tenantResponse = await request.post('/api/tenant', {
        headers: adminHeaders,
        data: {
          name: `Tenant aislado ${suffix}`,
          slug: `tenant-aislado-${suffix}`.toLowerCase(),
          start_with_trial: true,
        },
      });
      expect(tenantResponse.status(), await tenantResponse.text()).toBe(201);
      const foreignTenant = (await tenantResponse.json()) as { id: string };

      const createForeignLocationResponse = await request.post(
        `/api/locations?tenant_id=${foreignTenant.id}`,
        {
          headers: adminHeaders,
          data: {
            name: `Sucursal aislada ${suffix}`,
            address_line: 'Avenida del tenant aislado',
            city: 'Caracas',
            state: 'Distrito Capital',
            country: 'VE',
            latitude: 10.48,
            longitude: -66.9,
            timezone: 'America/Caracas',
            is_primary: true,
            business_hours: businessHours,
          },
        },
      );
      expect(
        createForeignLocationResponse.status(),
        await createForeignLocationResponse.text(),
      ).toBe(201);

      const foreignLocationsResponse = await request.get(
        `/api/locations?tenant_id=${foreignTenant.id}`,
        { headers: adminHeaders },
      );
      expect(foreignLocationsResponse.ok(), await foreignLocationsResponse.text()).toBeTruthy();
      const foreignLocations = (await foreignLocationsResponse.json()) as Entity[];
      expect(foreignLocations.length).toBeGreaterThan(0);
      const foreignLocation = foreignLocations[0];
      const forbidden = await request.get(`/api/locations/${foreignLocation.id}`, {
        headers: tenantHeaders,
      });
      expect([403, 404]).toContain(forbidden.status());
    });

    await test.step('la interfaz refleja las entidades creadas sin errores de aplicación', async () => {
      await login(page, tenantEmail, tenantPassword);
      for (const [route, expected] of [
        ['/locations', northBranch.name],
        ['/employees', employee.name],
        ['/services', service.name],
      ] as const) {
        await page.goto(route);
        await expect(page.locator('main')).toBeVisible();
        await expect(page.locator('body')).toContainText(expected);
        await expect(page.locator('body')).not.toContainText(
          /application error|internal server error/i,
        );
      }
    });
  });
});
