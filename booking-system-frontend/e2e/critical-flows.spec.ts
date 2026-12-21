import { expect, test } from '@playwright/test';
import { login } from './helpers';

const tenantEmail = process.env.E2E_TENANT_EMAIL || '';
const tenantPassword = process.env.E2E_TENANT_PASSWORD || '';
const tenantSlug = process.env.E2E_TENANT_SLUG || '';

test.describe('flujos críticos del negocio', () => {
  test.beforeEach(() =>
    test.skip(!tenantEmail || !tenantPassword, 'Configura credenciales E2E del tenant.'),
  );

  test('login, panel y módulos operativos principales', async ({ page }) => {
    await login(page, tenantEmail, tenantPassword);
    await expect(page.getByText(/bienvenido|resumen operativo/i).first()).toBeVisible();
    for (const route of [
      '/bookings',
      '/customers',
      '/services',
      '/employees',
      '/locations',
      '/reports',
      '/billing',
    ]) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      await expect(page.locator('body')).not.toContainText(
        /application error|internal server error/i,
      );
    }
  });

  test('reserva pública carga selección y disponibilidad', async ({ page }) => {
    test.skip(!tenantSlug, 'Configura E2E_TENANT_SLUG.');
    await page.goto(`/book/${tenantSlug}`);
    await expect(page.getByText(/sede principal e2e/i)).toBeVisible();
    await page.getByText(/sede principal e2e/i).click();
    await page.getByRole('button', { name: /continuar/i }).click();
    await expect(page.getByText(/consulta e2e/i)).toBeVisible();
    await expect(page.locator('body')).not.toContainText(
      /application error|internal server error/i,
    );
  });

  test('sucursales muestra mapa, horario y asignaciones operativas', async ({ page }) => {
    await login(page, tenantEmail, tenantPassword);
    await page.goto('/locations');
    await expect(page.getByRole('heading', { name: 'Sucursales', exact: true })).toBeVisible();
    await page
      .locator('tr, article')
      .filter({ hasText: /sede principal e2e/i })
      .getByRole('button', { name: /gestionar/i })
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('tab', { name: 'Horarios', exact: true }).click();
    await expect(dialog.getByLabel('Apertura Lunes 1', { exact: true })).toBeVisible();
    await dialog.getByRole('tab', { name: 'Servicios', exact: true }).click();
    await expect(page.getByRole('heading', { name: /capacidad operativa/i })).toBeVisible();
    await expect(page.getByText(/consulta e2e/i)).toBeVisible();
    await dialog.getByRole('tab', { name: 'Profesionales', exact: true }).click();
    await expect(dialog.getByText(/profesional e2e/i)).toBeVisible();
  });

  test('facturación expone plan, consumo, facturas y solicitudes de cambio', async ({ page }) => {
    await login(page, tenantEmail, tenantPassword);
    await page.goto('/billing');
    await expect(page.getByRole('heading', { name: /plan y consumo/i })).toBeVisible();
    await expect(page.getByText(/uso del periodo/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Facturas', exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: /solicitar upgrade|solicitar cambio|plan actual/i }).first(),
    ).toBeVisible();
  });
});
