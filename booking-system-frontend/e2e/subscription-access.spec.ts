import { expect, test } from '@playwright/test';
import { apiLogin, bearer, login } from './helpers';

test('una suscripción cancelada conserva recuperación y bloquea operaciones nuevas', async ({
  request,
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'chromium-desktop',
    'El escenario comercial muta una sola vez la base aislada.',
  );
  const tenantId = process.env.E2E_BILLING_TENANT_ID!;
  const adminEmail = process.env.E2E_ADMIN_EMAIL!;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD!;
  const ownerEmail = process.env.E2E_TENANT_EMAIL!;
  const ownerPassword = process.env.E2E_TENANT_PASSWORD!;
  test.skip(!tenantId || !adminEmail || !ownerEmail, 'Requiere el seed E2E aislado.');
  const adminHeaders = bearer(await apiLogin(request, adminEmail, adminPassword));
  const ownerHeaders = bearer(await apiLogin(request, ownerEmail, ownerPassword));
  const before = await request.get(`/api/billing/tenants/${tenantId}`, { headers: adminHeaders });
  expect(before.ok(), await before.text()).toBeTruthy();
  const context = (await before.json()) as {
    subscription: { plan_id: string; plan_price: { interval: string } | null };
    tenant: { slug: string };
  };
  try {
    const canceled = await request.post(`/api/billing/tenants/${tenantId}/manage-subscription`, {
      headers: adminHeaders,
      data: { action: 'CANCEL_NOW', reason: 'Prueba aislada del modo limitado' },
    });
    expect(canceled.ok(), await canceled.text()).toBeTruthy();
    const access = await request.get('/api/billing/me/access', { headers: ownerHeaders });
    expect(await access.json()).toMatchObject({
      mode: 'LIMITED',
      can_create_bookings: false,
      can_manage_existing_bookings: true,
      can_manage_security: true,
      can_manage_billing: true,
    });
    expect((await request.get('/api/bookings', { headers: ownerHeaders })).ok()).toBeTruthy();
    expect((await request.get('/api/billing/me', { headers: ownerHeaders })).ok()).toBeTruthy();
    const creation = await request.post('/api/employees', {
      headers: ownerHeaders,
      data: { name: 'No debe crearse', email: 'restricted@bukky.test' },
    });
    expect(creation.status()).toBe(403);
    const publicFlow = await request.get(
      `/api/public/tenants/${context.tenant.slug}/bookings/services`,
    );
    expect(publicFlow.status()).toBe(403);
    expect(await publicFlow.json()).toMatchObject({ code: 'PUBLIC_BOOKING_UNAVAILABLE' });
    await login(page, ownerEmail, ownerPassword);
    await page.goto('/dashboard');
    await expect(page.getByRole('status').filter({ hasText: 'Modo limitado' })).toBeVisible();
    await page
      .getByRole('status')
      .filter({ hasText: 'Modo limitado' })
      .getByRole('link', { name: 'Plan y facturación' })
      .click();
    await expect(page).toHaveURL(/\/billing$/);
  } finally {
    const restored = await request.post(`/api/billing/tenants/${tenantId}/assign-plan`, {
      headers: adminHeaders,
      data: {
        plan_id: context.subscription.plan_id,
        interval: context.subscription.plan_price?.interval ?? 'MONTH',
        reason: 'Restauración del escenario comercial E2E',
      },
    });
    expect(restored.ok(), await restored.text()).toBeTruthy();
  }
});
