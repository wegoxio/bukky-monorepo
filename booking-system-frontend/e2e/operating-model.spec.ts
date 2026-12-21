import { expect, test } from '@playwright/test';
import { apiLogin, bearer, login } from './helpers';

for (const count of [0, 1, 2]) {
  test(`reserva pública con ${count} profesionales elegibles`, async ({ page }) => {
    const slug = process.env.E2E_TENANT_SLUG;
    test.skip(!slug, 'Requiere negocio E2E.');
    await page.route('**/bookings/eligible-employees?**', (route) =>
      route.fulfill({
        json: Array.from({ length: count }, (_, index) => ({
          id:
            index === 0
              ? '00000000-0000-4000-8000-000000000106'
              : '00000000-0000-4000-8000-000000000107',
          name: `Elegible ${index + 1}`,
          avatar_url: null,
          working_days: [0, 1, 2, 3, 4, 5, 6],
        })),
      }),
    );
    await page.goto(`/book/${slug}`);
    await page.getByText(/sede principal e2e/i).click();
    await page.getByRole('button', { name: /continuar/i }).click();
    await page.getByRole('button', { name: /consulta e2e/i }).click();
    await page.getByRole('button', { name: /continuar/i }).click();
    if (count === 0) {
      await expect(
        page.getByText('No hay profesionales disponibles para esta selección.'),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: /continuar/i })).toBeDisabled();
    } else if (count === 1) {
      await expect(page.getByText('Slots disponibles')).toBeVisible();
      await expect(page.getByRole('button', { name: /Elegible 1/ })).toHaveCount(0);
      await page.getByRole('button', { name: 'Atrás', exact: true }).click();
      await expect(page.getByRole('button', { name: /consulta e2e/i })).toBeVisible();
    } else {
      await expect(page.getByRole('button', { name: /Elegible 1/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /Elegible 2/ })).toBeVisible();
    }
  });
}

test('alta individual y conversión conservan propietario, profesional y plan', async ({
  page,
  request,
}) => {
  test.skip(process.env.E2E_ALLOW_WRITES !== 'true', 'Requiere stack aislado.');
  const email = process.env.E2E_ADMIN_EMAIL!;
  const password = process.env.E2E_ADMIN_PASSWORD!;
  const suffix = Date.now().toString(36);
  await login(page, email, password);
  await page.goto('/tenants');
  await page.getByRole('button', { name: 'Crear negocio', exact: true }).click();
  await page.getByRole('radio', { name: /Individual/ }).check();
  await page.locator('#tenant-name').fill(`Individual ${suffix}`);
  await page.locator('#tenant-invite-admin-name').fill('Propietaria individual');
  await page.locator('#tenant-invite-admin-email').fill(`individual-${suffix}@bukky.test`);
  const createdResponse = page.waitForResponse(
    (r) => r.url().endsWith('/api/tenant') && r.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: /Crear negocio/, exact: false })
    .last()
    .click();
  const response = await createdResponse;
  expect(response.status(), await response.text()).toBe(201);
  const tenant = (await response.json()) as {
    id: string;
    operating_model: string;
    primary_owner_user_id: string;
  };
  expect(tenant.operating_model).toBe('SOLO_PROVIDER');
  const headers = bearer(await apiLogin(request, email, password));
  const invalidReason = await request.patch(`/api/tenant/${tenant.id}/operating-model`, {
    headers,
    data: { operating_model: 'TEAM', reason: '   ' },
  });
  expect(invalidReason.status(), await invalidReason.text()).toBe(400);
  const disableOwner = await request.patch(
    `/api/users/tenant-admins/${tenant.primary_owner_user_id}`,
    { headers, data: { is_active: false } },
  );
  expect(disableOwner.status(), await disableOwner.text()).toBe(409);
  const updateOwner = await request.patch(
    `/api/users/tenant-admins/${tenant.primary_owner_user_id}`,
    { headers, data: { name: 'Propietaria individual' } },
  );
  expect(updateOwner.status(), await updateOwner.text()).toBe(200);
  const options = await request.get(`/api/tenant/${tenant.id}/operating-model`, { headers });
  const before = (await options.json()) as {
    employees: Array<{ id: string; owner_user_id: string }>;
  };
  expect(before.employees).toHaveLength(1);
  expect(before.employees[0].owner_user_id).toBe(tenant.primary_owner_user_id);
  await page.goto(`/tenants/${tenant.id}`);
  await expect(page.getByText('Alta pendiente', { exact: true })).toBeVisible();
  await expect(page.getByAltText('QR de reservas')).toHaveCount(0);
  await page.getByText('Modalidad y propietario', { exact: true }).click();
  const panel = page.getByRole('region', { name: 'Modalidad del negocio' });
  await expect(panel.getByText('Modalidad: Individual')).toBeVisible();
  await panel.getByRole('button', { name: 'Cambiar modalidad o propietario' }).click();
  await panel.getByLabel('Nueva modalidad').selectOption('TEAM');
  await panel.getByLabel('Motivo del cambio').fill('Ampliación del equipo');
  await panel.getByRole('button', { name: 'Guardar modalidad' }).click();
  await expect(panel.getByText('Modalidad: Equipo')).toBeVisible();
  await panel.getByRole('button', { name: 'Cambiar modalidad o propietario' }).click();
  await panel.getByLabel('Nueva modalidad').selectOption('SOLO_PROVIDER');
  await panel.getByLabel('Motivo del cambio').fill('Retorno a trabajo individual');
  await panel.getByRole('button', { name: 'Guardar modalidad' }).click();
  await expect(panel.getByText('Modalidad: Individual')).toBeVisible();
  const after = await request.get(`/api/tenant/${tenant.id}/operating-model`, { headers });
  expect(((await after.json()) as typeof before).employees).toEqual(before.employees);
});
