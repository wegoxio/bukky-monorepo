import {
  DEFAULT_COUNTRY_ISO2,
  findCountryIso2ByTimezone,
  getCountryMapCenter,
  hasCountryIso2,
  type CountryMapCenter,
} from '../constants/country-centers';

export function resolveCountryIso2ByLocale(locale?: string | null): string | null {
  const normalized = (locale ?? '').trim();
  if (!normalized) return null;
  const region =
    typeof Intl !== 'undefined' && 'Locale' in Intl
      ? (() => {
          try {
            return new Intl.Locale(normalized).region ?? null;
          } catch {
            return null;
          }
        })()
      : null;
  const fallback = normalized.match(/[-_]([A-Za-z]{2})\b/)?.[1]?.toUpperCase() ?? null;
  const candidate = (region ?? fallback)?.toUpperCase() ?? null;
  if (!candidate) return null;
  return hasCountryIso2(candidate) ? candidate : null;
}

export function resolveCountryIso2ByTimezone(timezone?: string | null): string | null {
  return findCountryIso2ByTimezone(timezone);
}

/**
 * Determina el país donde reside el usuario para abrir el mapa de dirección
 * en ese país. La zona horaria del dispositivo es la señal más precisa; el
 * locale del navegador sirve de respaldo y, en último caso, se usa el país
 * por defecto del producto.
 */
export function detectResidenceCountryIso2(): string {
  if (typeof window === 'undefined') return DEFAULT_COUNTRY_ISO2;
  const byTimezone = resolveCountryIso2ByTimezone(
    Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
  );
  if (byTimezone) return byTimezone;
  const byLocale = resolveCountryIso2ByLocale(
    typeof navigator !== 'undefined' ? navigator.language : null,
  );
  return byLocale ?? DEFAULT_COUNTRY_ISO2;
}

export function detectResidenceCountry(): CountryMapCenter {
  return getCountryMapCenter(detectResidenceCountryIso2());
}
