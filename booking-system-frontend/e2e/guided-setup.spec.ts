import { expect, test } from '@playwright/test';

test.describe('Alta guiada obligatoria', () => {
  test.describe.configure({ retries: 0 });
  for (const mode of ['solo', 'team']) {
    test(`${mode}: invitación hasta agenda disponible`, async ({ page }, info) => {
      // This journey activates an account and persists every onboarding step.
      test.setTimeout(120_000);
      test.skip(process.env.E2E_ALLOW_WRITES !== 'true', 'Solo stack aislado.');
      const device = info.project.name.includes('mobile') ? 'mobile' : 'desktop';
      const slug = `setup-${mode}-${device}`;
      await page.route('**/api/geocoding?*', (route) =>
        route.fulfill({
          json: {
            results: [
              { display_name: 'Calle de prueba 10, Madrid', lat: '40.4168', lon: '-3.7038' },
            ],
          },
        }),
      );
      await page.goto(
        `/activate-account?token=bukky-e2e-guided-setup-${mode}-${device}-invitation-only`,
      );
      await page.locator('#activate-account-name').fill('Profesional de prueba');
      await page.locator('#activate-account-password').fill('BukkyE2E123!');
      await page.locator('#activate-account-confirm-password').fill('BukkyE2E123!');
      await page.getByRole('button', { name: 'Completar acceso', exact: true }).click();
      await expect(page).toHaveURL(/\/setup$/);
      await page.goto('/services');
      // La redireccion depende de restaurar la sesion con la cookie de refresh y de
      // cargar el acceso del tenant, asi que damos margen a la app antes de exigir la URL.
      await expect(page).toHaveURL(/\/setup$/, { timeout: 30_000 });
      await expect(page.getByRole('progressbar')).toBeVisible();
      await expect(page.getByLabel('Horario de apertura Lunes inicio 1')).toHaveCount(0);
      await page.getByLabel('Nombre de la sucursal', { exact: true }).fill('Mi primera sucursal');
      await page.getByLabel('Dirección', { exact: true }).fill('Calle de prueba 10');
      await page.getByRole('button', { name: 'Buscar dirección', exact: true }).click();
      await page.getByRole('button', { name: 'Calle de prueba 10, Madrid', exact: true }).click();
      await page.getByRole('combobox', { name: 'Zona horaria', exact: true }).click();
      await page.getByRole('option', { name: /Caracas/ }).click();
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await expect(
        page.getByRole('button', { name: 'Lun–vie · 09:00–18:00', exact: true }),
      ).toBeVisible();
      await page.reload();
      await expect(page.getByLabel('Nombre de la sucursal', { exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Lun–vie · 09:00–18:00', exact: true }).click();
      await page.getByRole('button', { name: 'Personalizar días y franjas', exact: true }).click();
      await page.getByLabel('Horario de apertura Lunes fin 1').fill('08:00');
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'Revisa el lunes' })).toBeVisible();
      await page.getByLabel('Horario de apertura Lunes fin 1').fill('18:00');
      await page.getByRole('button', { name: 'Ocultar ajustes manuales', exact: true }).click();
      await page.screenshot({ path: info.outputPath('horarios.png'), fullPage: true });
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await expect(
        page.getByText(
          mode === 'solo' ? 'Te asignaremos este servicio automáticamente.' : 'Yo también atiendo',
          { exact: false },
        ),
      ).toBeVisible();
      await page.reload();
      if (mode === 'team') {
        if (device === 'desktop') {
          await page.getByLabel('Otra persona', { exact: true }).check();
          await page
            .getByLabel('Nombre del profesional', { exact: true })
            .fill('Profesional del equipo');
          await page
            .getByLabel('Correo para avisos de citas', { exact: true })
            .fill(`${slug}-staff@bukky.test`);
        }
        await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      }
      await page.getByLabel('Nombre del servicio', { exact: true }).fill('Consulta inicial');
      await page.getByLabel('Duración en minutos', { exact: true }).fill('30');
      await expect(page.getByLabel('Precio base', { exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Crear método', exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('button', { name: 'Crear método', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await expect(page.getByLabel('Moneda del precio base')).toBeVisible();
      await page.reload();
      await expect(page.getByLabel('Moneda del precio base')).toHaveAttribute('role', 'combobox');
      // El selector de monedas trae buscador: se encuentra la moneda por código o por nombre.
      await page.getByLabel('Moneda del precio base').click();
      const currencySearch = page.getByLabel('Busca por código o nombre de la moneda');
      await expect(currencySearch).toBeFocused();
      await currencySearch.fill('usd');
      await expect(page.getByRole('option', { name: /USD/ })).toBeVisible();
      await currencySearch.fill('d[oó]lar estadounidense');
      await expect(page.getByRole('option', { name: /d[oó]lar estadounidense/i })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('listbox')).toHaveCount(0);
      await page.getByLabel('Precio base', { exact: true }).fill('25');
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await expect(
        page.getByRole('button', { name: 'Usar horario de apertura', exact: true }),
      ).toBeVisible();
      await page.reload();
      await page.getByRole('button', { name: /Tu primer servicio/ }).click();
      await expect(page.getByLabel('Nombre del servicio', { exact: true })).toHaveValue(
        'Consulta inicial',
      );
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await expect(page.getByLabel('Precio base', { exact: true })).toHaveValue('25.00');
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await page.getByRole('button', { name: 'Usar horario de apertura', exact: true }).click();
      await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click();
      await expect(page.getByText(/Hay horarios disponibles el/)).toBeVisible();
      await page.screenshot({ path: info.outputPath('agenda-lista.png'), fullPage: true });
      await page.getByRole('button', { name: 'Abrir mi agenda', exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard$/);
      await page.goto(`/book/${slug}`);
      await page.getByText('Mi primera sucursal', { exact: true }).click();
      await page.getByRole('button', { name: /continuar/i }).click();
      await page.getByRole('button', { name: /Consulta inicial/i }).click();
      await page.getByRole('button', { name: /continuar/i }).click();
      await expect(page.getByText('Slots disponibles')).toBeVisible();
      await expect(
        page.getByRole('button', { name: /Profesional de prueba|Profesional del equipo/ }),
      ).toHaveCount(0);
    });
  }
});
