import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_GEOCODING_COUNTRY_ISO2,
  getCountryMapCenter,
  hasCountryIso2,
} from '@/modules/locations/constants/country-centers';

type GeocodingResult = {
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    city?: string;
    state?: string;
    country?: string;
    postcode?: string;
    country_code?: string;
  };
};

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    district?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    postcode?: string;
  };
};

type NominatimResult = GeocodingResult & {
  address?: GeocodingResult['address'] & {
    country_code?: string;
    town?: string;
    village?: string;
    municipality?: string;
  };
};

const providerHeaders = {
  Accept: 'application/json',
  'Accept-Language': 'es-VE,es;q=0.9',
  'User-Agent': 'Bukky/1.0 (develop@wegox.io)',
};

function resolveRequestedCountry(request: NextRequest): string {
  const requested = (request.nextUrl.searchParams.get('country') ?? '').trim().toUpperCase();
  return hasCountryIso2(requested) ? requested : DEFAULT_GEOCODING_COUNTRY_ISO2;
}

async function fetchPhoton(
  query: string,
  country: string,
  signal: AbortSignal,
): Promise<GeocodingResult[]> {
  const center = getCountryMapCenter(country);
  const params = new URLSearchParams({
    q: query,
    limit: '8',
    // Photon solo admite default|de|en|fr; 'default' devuelve el nombre local.
    lang: 'default',
  });
  if (country === DEFAULT_GEOCODING_COUNTRY_ISO2) params.set('bbox', '-73.5,0.5,-59.5,12.3');
  else {
    params.set('lat', String(center.latitude));
    params.set('lon', String(center.longitude));
  }
  const response = await fetch(`https://photon.komoot.io/api?${params}`, {
    headers: providerHeaders,
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Photon responded ${response.status}`);

  const payload = (await response.json()) as { features?: PhotonFeature[] };
  return (payload.features ?? []).map((feature) => {
    const properties = feature.properties;
    const displayName = [
      properties.name,
      [properties.housenumber, properties.street].filter(Boolean).join(' '),
      properties.district,
      properties.city,
      properties.state,
      properties.postcode,
      properties.country,
    ]
      .filter(Boolean)
      .filter((value, index, values) => values.indexOf(value) === index)
      .join(', ');
    return {
      display_name: displayName,
      lat: String(feature.geometry.coordinates[1]),
      lon: String(feature.geometry.coordinates[0]),
      address: {
        city: properties.city ?? properties.district,
        state: properties.state,
        country: properties.country,
        postcode: properties.postcode,
        country_code: properties.countrycode,
      },
    };
  });
}

async function fetchNominatim(
  query: string,
  country: string,
  signal: AbortSignal,
): Promise<GeocodingResult[]> {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    limit: '8',
    countrycodes: country.toLowerCase(),
    addressdetails: '1',
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: providerHeaders,
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Nominatim responded ${response.status}`);

  const payload = (await response.json()) as NominatimResult[];
  return payload.map((result) => ({
    display_name: result.display_name,
    lat: result.lat,
    lon: result.lon,
    address: {
      city:
        result.address?.city ??
        result.address?.town ??
        result.address?.village ??
        result.address?.municipality,
      state: result.address?.state,
      country: result.address?.country,
      postcode: result.address?.postcode,
      country_code: result.address?.country_code,
    },
  }));
}

async function reverseNominatim(
  latitude: number,
  longitude: number,
  signal: AbortSignal,
): Promise<GeocodingResult | null> {
  const params = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    format: 'jsonv2',
    addressdetails: '1',
    zoom: '18',
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
    headers: providerHeaders,
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Nominatim responded ${response.status}`);

  const result = (await response.json()) as NominatimResult;
  return {
    display_name: result.display_name,
    lat: result.lat,
    lon: result.lon,
    address: {
      city:
        result.address?.city ??
        result.address?.town ??
        result.address?.village ??
        result.address?.municipality,
      state: result.address?.state,
      country: result.address?.country,
      postcode: result.address?.postcode,
      country_code: result.address?.country_code,
    },
  };
}

function distanceToCenter(result: GeocodingResult, latitude: number, longitude: number): number {
  const lat = Number(result.lat);
  const lon = Number(result.lon);
  return Math.hypot(lat - latitude, lon - longitude);
}

export async function GET(request: NextRequest) {
  const rawLatitude = request.nextUrl.searchParams.get('lat');
  const rawLongitude = request.nextUrl.searchParams.get('lon');
  const latitude = Number(rawLatitude);
  const longitude = Number(rawLongitude);
  const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  const hasCoordinates = rawLatitude !== null || rawLongitude !== null;
  const isReverseLookup =
    Boolean(rawLatitude?.trim() && rawLongitude?.trim()) &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180;
  if (hasCoordinates && !isReverseLookup) {
    return NextResponse.json({ message: 'Coordenadas inválidas.' }, { status: 400 });
  }
  if (!isReverseLookup && (query.length < 3 || query.length > 160)) {
    return NextResponse.json({ results: [] }, { status: 200 });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    if (isReverseLookup) {
      const result = await reverseNominatim(latitude, longitude, controller.signal);
      return NextResponse.json({ result });
    }

    const country = resolveRequestedCountry(request);
    const center = getCountryMapCenter(country);
    const providerResults = await Promise.allSettled([
      fetchPhoton(`${query}, ${center.label}`, country, controller.signal),
      fetchNominatim(query, country, controller.signal),
    ]);
    const providerValues = providerResults.flatMap((result) =>
      result.status === 'fulfilled' ? result.value : [],
    );
    const unique = providerValues.filter(
      (result, index, values) =>
        values.findIndex(
          (candidate) =>
            Math.abs(Number(candidate.lat) - Number(result.lat)) < 0.0001 &&
            Math.abs(Number(candidate.lon) - Number(result.lon)) < 0.0001,
        ) === index,
    );
    const inCountry = unique.filter(
      (result) => result.address?.country_code?.toUpperCase() === country,
    );
    // Si el país no arroja resultados se muestran los más cercanos para no dejar
    // la búsqueda en blanco.
    const results = (
      inCountry.length
        ? inCountry
        : [...unique].sort(
            (left, right) =>
              distanceToCenter(left, center.latitude, center.longitude) -
              distanceToCenter(right, center.latitude, center.longitude),
          )
    ).slice(0, 8);

    if (!results.length && providerResults.every((result) => result.status === 'rejected')) {
      throw new Error('Todos los proveedores de geocodificación fallaron');
    }

    return NextResponse.json(
      { results },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } },
    );
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    return NextResponse.json(
      {
        message: timedOut
          ? 'La búsqueda tardó demasiado. Intenta nuevamente.'
          : 'El buscador de direcciones no está disponible temporalmente.',
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
