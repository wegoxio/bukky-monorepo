import { APIRequestContext, APIResponse, expect, Page } from '@playwright/test';

export async function login(page: Page, email: string, password: string) {
  await page.goto('/');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: /entrar al panel|iniciar sesión/i }).click();
  await expect(page).toHaveURL(
    /dashboard|tenants|billing|locations|services|employees|bookings|reports/,
  );
}

export async function apiLogin(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<string> {
  const response = await request.post('/api/auth/login', {
    data: { email, password },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const body = (await response.json()) as { access_token?: string };
  expect(body.access_token).toBeTruthy();
  return body.access_token!;
}

export function bearer(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export async function expectApiError(
  response: APIResponse,
  status: number,
  message: RegExp,
): Promise<void> {
  expect(response.status(), await response.text()).toBe(status);
  const body = (await response.json()) as { message?: string | string[] };
  const rendered = Array.isArray(body.message) ? body.message.join(' ') : (body.message ?? '');
  expect(rendered).toMatch(message);
}
