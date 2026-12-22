import { afterEach, describe, expect, it, vi } from 'vitest';

function stubBrowser() {
  vi.stubGlobal('document', { cookie: '' });
  vi.stubGlobal('window', {
    localStorage: {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    },
  });
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function importService() {
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.test/api');
  return import('./email-preview.service');
}

describe('fetchEmailPreview', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('requests the single customer email with the draft palette in the query string', async () => {
    stubBrowser();
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      jsonResponse(200, {
        template: 'BOOKING',
        event: 'BOOKING_CONFIRMED',
        audience: 'CUSTOMER',
        subject: 'Cita confirmada en Barberia Centro',
        html: '<html><body>preview</body></html>',
        text: 'preview',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { fetchEmailPreview } = await importService();

    const result = await fetchEmailPreview(
      {
        theme: {
          primary: '#123456',
          secondary: '#f0f0f5',
          tertiary: '#202020',
          textPrimary: '#101010',
          textSecondary: '#303030',
        },
        appName: 'Barberia Centro',
      },
      'token-123',
    );

    expect(result.subject).toBe('Cita confirmada en Barberia Centro');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://api.example.test/api/notifications/email-preview?appName=Barberia+Centro&primary=%23123456&secondary=%23f0f0f5&tertiary=%23202020&textPrimary=%23101010&textSecondary=%23303030',
    );
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.headers).toEqual(
      expect.objectContaining({
        Authorization: 'Bearer token-123',
      }),
    );
  });

  it('allows requesting a specific email variant when needed', async () => {
    stubBrowser();
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      jsonResponse(200, {
        template: 'BOOKING',
        event: 'BOOKING_CANCELLED',
        audience: 'CUSTOMER',
        subject: 'Actualización de tu cita',
        html: '<html><body>preview</body></html>',
        text: 'preview',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { fetchEmailPreview } = await importService();

    await fetchEmailPreview(
      {
        template: 'BOOKING',
        event: 'BOOKING_CANCELLED',
        audience: 'CUSTOMER',
        theme: { primary: '#123456' },
      },
      'token-123',
    );

    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://api.example.test/api/notifications/email-preview?template=BOOKING&event=BOOKING_CANCELLED&audience=CUSTOMER&primary=%23123456',
    );
  });
});
