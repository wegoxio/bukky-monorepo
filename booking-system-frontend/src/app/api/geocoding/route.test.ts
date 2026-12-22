import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

type FetchCall = { url: string; init?: RequestInit };

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubProviders(calls: FetchCall[]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes('photon.komoot.io')) {
      return jsonResponse({
        features: [
          {
            geometry: { coordinates: [-74.0721, 4.711] },
            properties: {
              name: 'Carrera 7',
              city: 'Bogotá',
              state: 'Bogota',
              country: 'Colombia',
              countrycode: 'CO',
              postcode: '110111',
            },
          },
          {
            geometry: { coordinates: [-3.7038, 40.4168] },
            properties: {
              name: 'Calle de Alcalá',
              city: 'Madrid',
              country: 'España',
              countrycode: 'ES',
            },
          },
        ],
      });
    }
    if (url.includes('/reverse')) {
      return jsonResponse({
        display_name: 'Carrera 7, Bogotá, Colombia',
        lat: '4.7110',
        lon: '-74.0721',
        address: { country: 'Colombia', country_code: 'co', city: 'Bogotá' },
      });
    }
    return jsonResponse([
      {
        display_name: 'Carrera 7, Bogotá, Colombia',
        lat: '4.7110',
        lon: '-74.0721',
        address: { country: 'Colombia', country_code: 'co', city: 'Bogotá' },
      },
      {
        display_name: 'Calle de Alcalá, Madrid, España',
        lat: '40.4168',
        lon: '-3.7038',
        address: { country: 'España', country_code: 'es', city: 'Madrid' },
      },
    ]);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Buscador de direcciones por país', () => {
  it('filtra los resultados por el país solicitado', async () => {
    const calls: FetchCall[] = [];
    stubProviders(calls);
    const request = new NextRequest('https://app.test/api/geocoding?q=Carrera+7&country=CO');
    const response = await GET(request);
    const body = (await response.json()) as { results: Array<{ display_name: string }> };

    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results.every((result) => result.display_name.includes('Bogotá'))).toBe(true);
    expect(body.results.some((result) => result.display_name.includes('Madrid'))).toBe(false);
  });

  it('envía el país a los proveedores de búsqueda', async () => {
    const calls: FetchCall[] = [];
    stubProviders(calls);
    await GET(new NextRequest('https://app.test/api/geocoding?q=Carrera+7&country=CO'));

    expect(calls.some((call) => call.url.includes('countrycodes=co'))).toBe(true);
    expect(calls.some((call) => call.url.includes('lat=4.6'))).toBe(true);
    expect(calls.some((call) => call.url.includes('Colombia'))).toBe(true);
  });

  it('usa Venezuela por defecto cuando no se indica un país', async () => {
    const calls: FetchCall[] = [];
    stubProviders(calls);
    await GET(new NextRequest('https://app.test/api/geocoding?q=Chacaito'));

    expect(calls.some((call) => call.url.includes('countrycodes=ve'))).toBe(true);
    expect(calls.some((call) => call.url.includes('bbox=-73.5'))).toBe(true);
  });

  it('devuelve la dirección del punto en cualquier país', async () => {
    stubProviders([]);
    const response = await GET(
      new NextRequest('https://app.test/api/geocoding?lat=4.711&lon=-74.072'),
    );
    const body = (await response.json()) as { result: { display_name: string } | null };

    expect(body.result?.display_name).toContain('Bogotá');
  });
});
