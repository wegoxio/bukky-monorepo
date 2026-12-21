import { test, expect } from '@playwright/test';
import { login, apiLogin, bearer } from './helpers';
test('métodos predeterminados y configuración visible', async ({ page }) => {
  await login(page, 'owner@bukky.test', 'BukkyE2E123!');
  await page.goto('/payment-methods');
  await expect(page.getByRole('heading', { name: 'Métodos de pago', exact: true })).toBeVisible();
  for (const name of ['Efectivo', 'Zelle', 'Pago móvil', 'Transferencia bancaria', 'Seguro médico'])
    await expect(page.getByRole('button', { name: new RegExp(name) }).last()).toBeVisible();
  await page.getByRole('button', { name: /Editar Pago móvil$/ }).click();
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Pago móvil');
  await page.getByRole('tab', { name: 'Datos para pagar', exact: true }).click();
  await expect(page.getByLabel('Nombre del dato').first()).toHaveValue('Banco');
  await expect(page.getByText('Datos visibles al cliente', { exact: true })).toBeVisible();
});
test('el cliente ve opción, moneda, precio especial e instrucciones antes de reservar', async ({
  page,
  request,
}, testInfo) => {
  test.skip(process.env.E2E_ALLOW_WRITES !== 'true', 'Solo en la base aislada.');
  const auth = bearer(await apiLogin(request, 'owner@bukky.test', 'BukkyE2E123!'));
  const name = 'Cobro guiado ' + testInfo.project.name + Date.now();
  const methodResponse = await request.post('/api/payment-methods', {
    headers: auth,
    data: {
      name,
      is_active: true,
      requires_confirmation: true,
      has_options: true,
      icon_name: 'ShieldCheck',
      currencies: ['USD'],
      image_url: null,
      fields: [{ label: 'Contacto', value: 'Recepción de prueba' }],
      instructions: 'Trae autorización',
      conditions: 'Revisión del comercio',
      options: [
        {
          name: 'Opción A',
          is_active: true,
          fields: [],
          instructions: 'Documento vigente',
          conditions: '',
          image_url: null,
        },
      ],
    },
  });
  expect(methodResponse.ok(), await methodResponse.text()).toBeTruthy();
  const method = await methodResponse.json();
  let serviceId = '';
  try {
    const created = await request.post('/api/services', {
      headers: auth,
      data: {
        name,
        duration_minutes: 30,
        price: 25,
        currency: 'USD',
        employee_ids: ['00000000-0000-4000-8000-000000000106'],
        location_ids: ['00000000-0000-4000-8000-000000000104'],
        payment_prices: [{ currency: 'USD', price: '25' }],
        payment_rates: [
          {
            method_id: method.id,
            option_id: method.options[0].id,
            currency: 'USD',
            price: '32.50',
          },
        ],
      },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    serviceId = (await created.json()).id;
    await page.goto('/book/e2e-salon');
    await page.getByText(/sede principal e2e/i).click();
    await page.getByRole('button', { name: /continuar/i }).click();
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await expect(page.getByRole('combobox', { name: 'Método', exact: true })).toHaveValue(
      method.id,
    );
    await expect(page.getByLabel('Opción admitida')).toHaveValue(method.options[0].id);
    await expect(page.getByLabel('Moneda e importe del servicio')).toContainText('32.50');
    await expect(page.getByText('Recepción de prueba', { exact: false })).toBeVisible();
    await expect(page.getByText(/La cita quedará pendiente/)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('payment-selection.png'), fullPage: true });
    await login(page, 'owner@bukky.test', 'BukkyE2E123!');
    await page.goto('/bookings');
    await page.getByRole('button', { name: 'Registrar cita', exact: true }).click();
    await page.getByRole('button', { name: 'Manual', exact: true }).click();
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Estado inicial' })).toHaveValue('PENDING');
    await expect(page.getByRole('combobox', { name: 'Estado inicial' })).toBeDisabled();
  } finally {
    if (serviceId)
      await request.patch('/api/services/' + serviceId + '/status', {
        headers: auth,
        data: { is_active: false },
      });
    await request.put('/api/payment-methods/' + method.id, {
      headers: auth,
      data: { ...method, is_active: false },
    });
  }
});
