import { expect, test } from '@playwright/test';
import { login } from './helpers';

const email = process.env.E2E_ADMIN_EMAIL || '';
const password = process.env.E2E_ADMIN_PASSWORD || '';
const tenantId = process.env.E2E_BILLING_TENANT_ID || '';
const allowWrites = process.env.E2E_ALLOW_WRITES === 'true';

test.describe('facturación administrativa', () => {
  test.beforeEach(() =>
    test.skip(!email || !password, 'Configura credenciales E2E de super admin.'),
  );

  test('catálogo, métricas y promociones se renderizan sin contradicciones', async ({ page }) => {
    await login(page, email, password);
    await page.goto('/billing');
    await expect(
      page.getByRole('heading', { name: /planes, precios y capacidades/i }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /cupones y promociones/i })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(
      /\bNaN\b|application error|internal server error/i,
    );
  });

  test('ficha comercial permite iniciar upgrade manual y conserva campos críticos', async ({
    page,
  }) => {
    test.skip(!tenantId, 'Configura E2E_BILLING_TENANT_ID.');
    await login(page, email, password);
    await page.goto(`/billing?tenant_id=${tenantId}`);
    const workspace = page.locator('[data-tour="billing-workspace"]');
    await expect(workspace.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(workspace.getByText(/suscripción, facturas y pagos de/i)).toBeVisible();
    await expect(
      workspace.getByRole('link', { name: /volver a la ficha del negocio/i }),
    ).toHaveAttribute('href', '/tenants/' + tenantId);
    await expect(page.getByRole('button', { name: /programar al vencimiento/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Bukky Base' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bukky Plus' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bukky Pro' })).toBeVisible();
    await expect(page.getByText(/\$30\s+USD\/mes/i)).toBeVisible();
    await expect(page.getByText(/\$45\s+USD\/mes/i)).toBeVisible();
    await expect(page.getByText(/\$60\s+USD\/mes/i)).toBeVisible();
    await expect(page.getByText(/3 sucursales · multisucursal/i)).toBeVisible();
    await expect(page.getByText(/10 sucursales · multisucursal/i)).toBeVisible();
    await expect(page.getByText(/9999 servicios/i)).toHaveCount(0);
    await expect(page.getByText(/plan 10|plan 20|plan 30/i)).toHaveCount(0);
    const action = page
      .getByRole('button', { name: /procesar alta|procesar upgrade|procesar cambio/i })
      .first();
    await action.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByLabel(/método de pago/i)).toBeVisible();
    await expect(page.getByLabel(/fecha de pago/i)).toBeVisible();
    await expect(page.getByLabel(/cupón o promoción/i)).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar', exact: true }).click();
  });

  test('upgrade manual confirma factura, pago y plan en una sola operación', async ({ page }) => {
    test.skip(!tenantId || !allowWrites, 'Requiere tenant aislado y E2E_ALLOW_WRITES=true.');
    await login(page, email, password);
    await page.goto(`/billing?tenant_id=${tenantId}`);
    await page
      .getByRole('button', { name: /procesar alta|procesar upgrade|procesar cambio/i })
      .first()
      .click();
    const reference = `E2E-${Date.now()}`;
    await page.getByLabel(/referencia del pago/i).fill(reference);
    await page.getByLabel(/método de pago/i).selectOption('BANK_TRANSFER');
    await page.getByRole('button', { name: /registrar pago y activar plan/i }).click();
    await expect(page.getByText(/aplicado y pago registrado/i)).toBeVisible();
    await expect(page.getByText(reference)).toBeVisible();
    await expect(page.getByRole('link', { name: /ver/i }).first()).toBeVisible();
  });

  test('crea y desactiva una promoción controlada', async ({ page }) => {
    test.skip(!allowWrites, 'Requiere E2E_ALLOW_WRITES=true.');
    await login(page, email, password);
    await page.goto('/billing');
    await page.getByRole('button', { name: /nueva promoción/i }).click();
    const code = `E2E${Date.now()}`;
    await page.getByLabel('Código').fill(code);
    await page.getByLabel('Nombre', { exact: true }).fill('Promoción E2E');
    await page.getByLabel('Valor', { exact: true }).fill('10');
    await page.getByRole('button', { name: /crear cupón/i }).click();
    await expect(page.getByText(code)).toBeVisible();
    const card = page.locator('article').filter({ hasText: code });
    await card.getByRole('button', { name: 'Activo' }).click();
    await expect(card.getByRole('button', { name: 'Inactivo' })).toBeVisible();
  });
});
