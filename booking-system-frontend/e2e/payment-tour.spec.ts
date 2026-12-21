import { test, expect } from '@playwright/test';
import { login } from './helpers';
test('la guía inicia el recorrido actualizado de pagos', async ({ page }, testInfo) => {
  await login(page, 'owner@bukky.test', 'BukkyE2E123!');
  await page.goto('/payment-methods');
  await expect(page.getByRole('heading', { name: 'Métodos de pago', exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('bukky-onboarding:open')));
  const guide = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: 'Métodos de pago', exact: true }) });
  await guide.getByRole('button', { name: /Abrir recorrido|Repetir/ }).click();
  if (testInfo.project.name === 'mobile-chrome') {
    await expect(
      page.getByText('La guía interactiva está optimizada para escritorio.'),
    ).toBeVisible();
    await expect(page.locator('.driver-popover-title')).toHaveCount(0);
    return;
  }
  await expect(page.locator('.driver-popover-title')).toHaveText('Tus formas de cobro');
  await expect(page.locator('.driver-popover-description')).toContainText('Pago móvil');
  await page.locator('.driver-popover-next-btn').click();
  await expect(page.locator('.driver-popover-title')).toHaveText('Datos y opciones');
  await page.screenshot({ path: testInfo.outputPath('payment-tour.png'), fullPage: true });
  await page.locator('.driver-popover-next-btn').click();
  await page.locator('.driver-popover-next-btn').click();
  await expect(page.locator('.driver-popover-description')).toContainText('no procesa ni acredita');
  await page.locator('.driver-popover-next-btn').click();
  await expect(page.locator('.driver-popover-title')).toHaveCount(0);
});
