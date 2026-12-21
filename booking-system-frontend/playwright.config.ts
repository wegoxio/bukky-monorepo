import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const hostname = new URL(baseURL).hostname.toLowerCase();
const safeHosts = new Set(['localhost', '127.0.0.1', '::1', 'gateway-e2e', 'frontend-e2e']);

if (!safeHosts.has(hostname)) {
  throw new Error(
    `E2E bloqueado para ${hostname}. Solo se permiten localhost y el stack Docker aislado.`,
  );
}

if (process.env.E2E_ALLOW_WRITES === 'true' && hostname !== 'gateway-e2e') {
  throw new Error(
    'E2E_ALLOW_WRITES solo está permitido dentro del stack Docker aislado (gateway-e2e).',
  );
}

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  // The isolated seed is intentionally shared and some billing scenarios
  // mutate it. Serial execution keeps those journeys deterministic.
  workers: 1,
  maxFailures: process.env.CI ? 5 : undefined,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] }, testIgnore: /billing-admin/ },
  ],
});
