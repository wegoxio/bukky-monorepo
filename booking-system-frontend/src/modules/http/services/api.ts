import {
  clearSessionTokens,
  getAccessToken,
  getCsrfToken,
  setAccessToken,
  syncCsrfTokenFromCookie,
} from '@/modules/auth/services/auth-session.service';
import type { RefreshResponse } from '@/types/auth.types';

const API_URL = process.env.NEXT_PUBLIC_API_URL;
const CSRF_HEADER_NAME = process.env.NEXT_PUBLIC_AUTH_CSRF_HEADER_NAME?.trim() || 'x-csrf-token';

if (!API_URL) {
  throw new Error('Falta NEXT_PUBLIC_API_URL en las variables de entorno');
}

type RequestOptions = RequestInit & {
  token?: string;
  skipAuthRefresh?: boolean;
  responseType?: 'auto' | 'json' | 'text' | 'blob';
};

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Resultado de intentar renovar la sesión con la cookie de refresh.
 *
 * - `refreshed`: el servidor entrego un access token nuevo.
 * - `invalid`: el servidor rechazo la sesion (401/403). La sesion ya no es valida.
 * - `unavailable`: el servidor no respondio de forma concluyente (red, 429, 5xx).
 *   La sesion puede seguir vigente, asi que no se debe destruir.
 */
export type SessionRefreshOutcome =
  { status: 'refreshed'; accessToken: string } | { status: 'invalid' } | { status: 'unavailable' };

let refreshInFlight: Promise<SessionRefreshOutcome> | null = null;

const REFRESH_MAX_ATTEMPTS = 3;
const REFRESH_RETRY_DELAYS_MS = [250, 750];
const TRANSIENT_STATUS_CODES = new Set([408, 425, 429, 500, 502, 503, 504]);

const CONNECTION_ERROR_MESSAGE =
  'No pudimos conectar con el servidor. Intenta nuevamente en unos segundos.';

const REQUEST_TIMEOUT_MESSAGE =
  'La solicitud tardó demasiado. Revisa tu conexión e intenta otra vez.';

const GENERIC_ERROR_MESSAGE = 'No pudimos completar la operación. Intenta nuevamente.';

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function toFriendlyNetworkError(error: unknown): ApiError {
  if (isAbortError(error)) {
    return new ApiError(REQUEST_TIMEOUT_MESSAGE, 0);
  }

  return new ApiError(CONNECTION_ERROR_MESSAGE, 0);
}

async function safeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    throw toFriendlyNetworkError(error);
  }
}

function statusToFriendlyMessage(status: number, statusText: string): string {
  if (status === 400) return 'Revisa los datos ingresados e intenta nuevamente.';
  if (status === 401) return 'Tu sesión expiró. Inicia sesión nuevamente.';
  if (status === 403) return 'No tienes permisos para realizar esta acción.';
  if (status === 404) return 'No encontramos la información solicitada.';
  if (status === 409) return 'La operación no se pudo completar por un conflicto de datos.';
  if (status === 422) return 'Hay datos inválidos. Corrígelos e intenta nuevamente.';
  if (status === 429) return 'Demasiados intentos. Espera un momento e intenta nuevamente.';
  if (status >= 500) return 'El servidor tuvo un problema. Intenta nuevamente en unos minutos.';

  return statusText?.trim() ? GENERIC_ERROR_MESSAGE : GENERIC_ERROR_MESSAGE;
}

function normalizeApiMessage(message: unknown, status: number, statusText: string): string {
  if (Array.isArray(message)) {
    const joined = message
      .map((item) => String(item).trim())
      .filter(Boolean)
      .join(', ');
    return joined || statusToFriendlyMessage(status, statusText);
  }

  if (typeof message !== 'string') {
    return statusToFriendlyMessage(status, statusText);
  }

  const normalized = message.trim();
  if (!normalized) {
    return statusToFriendlyMessage(status, statusText);
  }

  const technicalPatterns = [
    /networkerror/i,
    /failed to fetch/i,
    /fetch resource/i,
    /load failed/i,
    /cors/i,
    /http status/i,
    /internal server error/i,
    /bad gateway/i,
    /gateway timeout/i,
    /service unavailable/i,
    /^error\s+\d{3}/i,
    // Respuestas del framework y de sus complementos que llegan en inglés.
    /^bad request$/i,
    /^unauthorized$/i,
    /^forbidden$/i,
    /^not found$/i,
    /^conflict$/i,
    /^unprocessable entity$/i,
    /^method not allowed$/i,
    /too many requests/i,
    /throttler/i,
    /unsupported media type/i,
    /payload too large|file too large/i,
    /unexpected field/i,
    /validation failed/i,
    /^cannot (get|post|put|patch|delete|options|head)\b/i,
    // Mensajes por defecto de class-validator.
    /\bmust (be|not|contain|match|be longer|be shorter)/i,
    /\bshould not\b/i,
    /\bis not (an?|the)\b/i,
  ];

  if (technicalPatterns.some((pattern) => pattern.test(normalized))) {
    return statusToFriendlyMessage(status, statusText);
  }

  return normalized;
}

function buildHeaders(
  headers: HeadersInit | undefined,
  token: string | null,
  csrfToken: string | null,
  isFormData: boolean,
): HeadersInit {
  return {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(csrfToken ? { [CSRF_HEADER_NAME]: csrfToken } : {}),
    ...headers,
  };
}

function shouldTryRefresh(endpoint: string): boolean {
  const normalized = endpoint.toLowerCase();
  return !normalized.startsWith('/auth/login') && !normalized.startsWith('/auth/refresh');
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readRefreshPayload(response: Response): Promise<RefreshResponse | null> {
  return (await response.json().catch(() => null)) as RefreshResponse | null;
}

async function requestFreshTokens(): Promise<SessionRefreshOutcome> {
  const executeRefresh = async (csrfToken: string | null) =>
    safeFetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: csrfToken ? { [CSRF_HEADER_NAME]: csrfToken } : undefined,
    });

  const initialCsrfToken = syncCsrfTokenFromCookie() ?? getCsrfToken();

  for (let attempt = 0; attempt < REFRESH_MAX_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await wait(REFRESH_RETRY_DELAYS_MS[attempt - 1] ?? 0);

    let response: Response;
    try {
      response = await executeRefresh(initialCsrfToken);
    } catch {
      // Fallo de red: la sesion puede seguir vigente, reintentamos antes de abandonar.
      continue;
    }

    if (response.ok) {
      const data = await readRefreshPayload(response);
      if (!data?.access_token) {
        clearSessionTokens();
        return { status: 'invalid' };
      }

      setAccessToken(data.access_token);
      syncCsrfTokenFromCookie();
      return { status: 'refreshed', accessToken: data.access_token };
    }

    if (response.status === 401 || response.status === 403) {
      const syncedCookieToken = syncCsrfTokenFromCookie();
      if (syncedCookieToken && syncedCookieToken !== initialCsrfToken) {
        try {
          const retried = await executeRefresh(syncedCookieToken);
          if (retried.ok) {
            const data = await readRefreshPayload(retried);
            if (data?.access_token) {
              setAccessToken(data.access_token);
              syncCsrfTokenFromCookie();
              return { status: 'refreshed', accessToken: data.access_token };
            }
          }
        } catch {
          // Sin cookie resincronizada seguimos con el veredicto de sesion invalida.
        }
      }

      clearSessionTokens();
      return { status: 'invalid' };
    }

    if (!TRANSIENT_STATUS_CODES.has(response.status)) {
      clearSessionTokens();
      return { status: 'invalid' };
    }

    // 408/425/429/5xx: reintentamos sin destruir la sesion.
  }

  return { status: 'unavailable' };
}

export async function refreshAccessTokenWithStoredRefreshToken(): Promise<SessionRefreshOutcome> {
  if (!refreshInFlight) {
    refreshInFlight = requestFreshTokens().finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
}

async function parseErrorMessage(response: Response): Promise<string> {
  const errorData = await response.json().catch(() => null);
  return normalizeApiMessage(errorData?.message, response.status, response.statusText);
}

export async function apiFetch<t>(endpoint: string, options: RequestOptions = {}): Promise<t> {
  const { token, headers, skipAuthRefresh, responseType = 'auto', ...restOptions } = options;
  const isFormData = typeof FormData !== 'undefined' && restOptions.body instanceof FormData;

  const executeRequest = async (resolvedToken: string | null): Promise<Response> => {
    const csrfToken = getCsrfToken();

    return safeFetch(`${API_URL}${endpoint}`, {
      ...restOptions,
      cache: restOptions.cache ?? 'no-store',
      credentials: restOptions.credentials ?? 'include',
      headers: buildHeaders(headers, resolvedToken, csrfToken, isFormData),
    });
  };

  const initialToken = token ?? getAccessToken();
  let response = await executeRequest(initialToken);

  const canRetryWithRefresh =
    response.status === 401 && !skipAuthRefresh && shouldTryRefresh(endpoint);

  if (canRetryWithRefresh) {
    const refreshOutcome = await refreshAccessTokenWithStoredRefreshToken();
    if (refreshOutcome.status === 'refreshed') {
      response = await executeRequest(refreshOutcome.accessToken);
    }
  }

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status);
  }

  if (response.status === 204) {
    return undefined as t;
  }

  if (responseType === 'blob') {
    return response.blob() as t;
  }

  if (responseType === 'text') {
    return response.text() as t;
  }

  if (responseType === 'json') {
    return response.json();
  }

  const contentType = response.headers.get('content-type');
  if (contentType?.includes('application/json')) {
    return response.json();
  }

  return response.text() as t;
}
