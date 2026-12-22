'use client';
import PaymentMethodsManager from '@/modules/payments/PaymentMethodsManager';
import TimezoneSelect from '@/modules/ui/TimezoneSelect';
import CountrySelect from '@/modules/ui/CountrySelect';
import ServicePaymentEditor from '@/modules/payments/ServicePaymentEditor';
import type { PaymentPrice, PaymentRate } from '@/types/payment.types';
import { validateHours } from '../utils/setup-hours';
import {
  DEFAULT_COUNTRY_ISO2,
  findCountryIso2ByName,
  getCountryMapCenter,
  hasCountryIso2,
} from '@/modules/locations/constants/country-centers';
import { detectResidenceCountryIso2 } from '@/modules/locations/utils/residence-country';
import { useGeolocation } from '@/modules/locations/hooks/use-geolocation';
import { useCallback, useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useProductAccess } from '@/context/ProductAccessContext';
import { apiFetch } from '@/modules/http/services/api';
import type { BusinessHours as DayHours } from '@/types/location.types';
import { consumeOnboardingAutoStart } from '@/modules/onboarding/utils/onboarding-auto-start';
import OnboardingLayout from './OnboardingLayout';
import { SetupIllustration, businessSetupSteps } from './SetupVisual';
import styles from './setup.module.css';
type BusinessHours = DayHours[];
const LocationMap = dynamic(() => import('@/modules/locations/components/BukkyLocationMap'), {
  ssr: false,
});
type Setup = {
  required: boolean;
  model: 'SOLO_PROVIDER' | 'TEAM';
  slug: string;
  name: string;
  can_configure: boolean;
  schedule_saved: boolean;
  payment_methods_saved?: boolean;
  pricing_saved?: boolean;
  location: {
    name: string;
    address_line: string;
    latitude: string;
    longitude: string;
    timezone: string;
    business_hours: BusinessHours;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    postal_code?: string | null;
  } | null;
  employee: { name: string; email: string; owner_user_id: string | null } | null;
  service: {
    payment_prices?: PaymentPrice[] | null;
    payment_rates?: PaymentRate[] | null;
    name: string;
    duration_minutes: number;
    price: string;
    currency: string;
    requires_confirmation: boolean;
  } | null;
  schedule: Array<{ day_of_week: number; start_time_local: string; end_time_local: string }>;
};
const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const defaultHours = (): BusinessHours =>
  days.map((_, day_of_week) => ({
    day_of_week,
    is_open: day_of_week > 0 && day_of_week < 6,
    intervals: day_of_week > 0 && day_of_week < 6 ? [{ start: '09:00', end: '18:00' }] : [],
  }));
const inputClass =
  'mt-1 w-full rounded-xl border border-border bg-surface px-3 py-3 text-sm focus:outline-accent';
function alignTimezone(nextCountry: string, current: string): string {
  const center = getCountryMapCenter(nextCountry);
  if (center.timezones.includes(current)) return current;
  const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (center.timezones.includes(browserTimezone)) return browserTimezone;
  return center.timezones[0] ?? current;
}
const buttonClass =
  'rounded-xl bg-accent px-5 py-3 font-semibold text-accent-text disabled:opacity-50';

export default function BusinessSetupWizard() {
  const { token, user, logout } = useAuth();
  const { refresh } = useProductAccess();
  const router = useRouter();
  const [data, setData] = useState<Setup | null>(null);
  const [stage, setStage] = useState(0);
  const heading = useRef<HTMLLegendElement>(null);
  const requestedPosition = useRef(false);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [stage]);
  const [editingPayment, setEditingPayment] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [location, setLocation] = useState({ name: '', address_line: '', timezone: 'UTC' });
  const [point, setPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [country, setCountry] = useState(DEFAULT_COUNTRY_ISO2);
  const [place, setPlace] = useState({ city: '', state: '', postal_code: '' });
  const { locating, request: requestGeolocation } = useGeolocation();
  const [hours, setHours] = useState<BusinessHours>(defaultHours);
  const [schedule, setSchedule] = useState<BusinessHours>(defaultHours);
  const [professional, setProfessional] = useState({ myself: true, name: '', email: '' });
  const [service, setService] = useState({
    payment_prices: undefined as PaymentPrice[] | undefined,
    payment_rates: undefined as PaymentRate[] | undefined,
    name: '',
    duration_minutes: 45,
    price: 0,
    currency: 'USD',
    requires_confirmation: false,
  });
  const [results, setResults] = useState<
    Array<{
      display_name: string;
      lat: string;
      lon: string;
      address?: {
        city?: string;
        town?: string;
        state?: string;
        country?: string;
        postcode?: string;
        country_code?: string;
      };
    }>
  >([]);
  const [searching, setSearching] = useState(false);
  const [preview, setPreview] = useState<{
    date: string;
    timezone: string;
    slots: Array<{ start_at_utc: string; end_at_utc: string }>;
  } | null>(null);
  const steps = businessSetupSteps(data?.model ?? 'TEAM');
  const countryCenter = getCountryMapCenter(country);
  const serviceStage = data?.model === 'SOLO_PROVIDER' ? 2 : 3;
  const methodsStage = serviceStage + 1;
  const pricingStage = serviceStage + 2;
  const scheduleStage = serviceStage + 3;
  const reviewStage = serviceStage + 4;
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const next = await apiFetch<Setup>('/business-setup', { token });
      if (!next.required) {
        await refresh();
        router.replace('/dashboard');
        return;
      }
      setData(next);
      if (next.location) {
        setLocation(next.location);
        setPoint({
          latitude: Number(next.location.latitude),
          longitude: Number(next.location.longitude),
        });
        setPlace({
          city: next.location.city ?? '',
          state: next.location.state ?? '',
          postal_code: next.location.postal_code ?? '',
        });
        const savedCountry = findCountryIso2ByName(next.location.country);
        if (savedCountry && hasCountryIso2(savedCountry)) setCountry(savedCountry);
        setHours(
          next.location.business_hours.length ? next.location.business_hours : defaultHours(),
        );
      } else {
        const detected = detectResidenceCountryIso2();
        const center = getCountryMapCenter(detected);
        const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        setCountry(detected);
        setLocation((old) => ({
          ...old,
          timezone: center.timezones.includes(browserTimezone)
            ? browserTimezone
            : (center.timezones[0] ?? browserTimezone),
        }));
      }
      if (next.employee)
        setProfessional({
          myself: next.employee.owner_user_id === user?.id,
          name: next.employee.name,
          email: next.employee.email,
        });
      if (next.service)
        setService({
          payment_prices: next.service.payment_prices ?? undefined,
          payment_rates: next.service.payment_rates ?? undefined,
          name: next.service.name,
          duration_minutes: next.service.duration_minutes,
          price: Number(next.service.price),
          currency: next.service.currency,
          requires_confirmation: next.service.requires_confirmation,
        });
      if (next.schedule.length)
        setSchedule(
          days.map((_, day_of_week) => ({
            day_of_week,
            is_open: next.schedule.some((r) => r.day_of_week === day_of_week),
            intervals: next.schedule
              .filter((r) => r.day_of_week === day_of_week)
              .map((r) => ({
                start: r.start_time_local.slice(0, 5),
                end: r.end_time_local.slice(0, 5),
              })),
          })),
        );
      else if (next.location)
        setSchedule(
          next.location.business_hours.length ? next.location.business_hours : defaultHours(),
        );
      const serviceIndex = next.model === 'SOLO_PROVIDER' ? 2 : 3;
      setStage(
        !next.location
          ? 0
          : !next.location.business_hours.some((d) => d.is_open && d.intervals.length)
            ? 1
            : !next.employee
              ? 2
              : !next.service
                ? serviceIndex
                : next.payment_methods_saved === false
                  ? serviceIndex + 1
                  : next.pricing_saved === false
                    ? serviceIndex + 2
                    : !next.schedule_saved
                      ? serviceIndex + 3
                      : serviceIndex + 4,
      );
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo recuperar el progreso.');
    }
  }, [token, user, refresh, router]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (user?.id) consumeOnboardingAutoStart(user.id);
  }, [user?.id]);
  const inspect = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      setPreview(await apiFetch('/business-setup/preview', { token }));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No hay disponibilidad. Revisa los pasos anteriores.',
      );
    } finally {
      setBusy(false);
    }
  }, [token]);
  useEffect(() => {
    if (data && stage === reviewStage) void inspect();
  }, [data, stage, reviewStage, inspect]);
  async function search() {
    setSearching(true);
    setError('');
    try {
      const params = new URLSearchParams({ q: location.address_line, country });
      const response = await fetch('/api/geocoding?' + params);
      if (!response.ok)
        throw Error('No pudimos buscar la dirección. Puedes ubicarla directamente en el mapa.');
      const body = (await response.json()) as {
        results: typeof results;
      };
      setResults(body.results);
      if (!body.results.length)
        setError(
          'No encontramos esa dirección. Ajusta la búsqueda o marca su ubicación en el mapa.',
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo buscar.');
    } finally {
      setSearching(false);
    }
  }
  function changeCountry(nextCountry: string) {
    setCountry(nextCountry);
    setPoint(null);
    setPlace({ city: '', state: '', postal_code: '' });
    setLocation((old) => ({ ...old, timezone: alignTimezone(nextCountry, old.timezone) }));
  }
  const applyAddressDetails = useCallback(
    (address?: {
      city?: string;
      town?: string;
      state?: string;
      country?: string;
      postcode?: string;
      country_code?: string;
    }) => {
      if (!address) return;
      setPlace({
        city: address.city ?? address.town ?? '',
        state: address.state ?? '',
        postal_code: address.postcode ?? '',
      });
      const iso2 =
        (address.country_code ?? '').toUpperCase() || findCountryIso2ByName(address.country);
      if (iso2 && hasCountryIso2(iso2)) {
        setCountry(iso2);
        setLocation((old) => ({ ...old, timezone: alignTimezone(iso2, old.timezone) }));
      }
    },
    [],
  );
  const reverseGeocode = useCallback(
    async (latitude: number, longitude: number) => {
      try {
        const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude) });
        const response = await fetch('/api/geocoding?' + params);
        if (!response.ok) return;
        const body = (await response.json()) as {
          result?: {
            display_name: string;
            address?: {
              city?: string;
              town?: string;
              state?: string;
              country?: string;
              postcode?: string;
              country_code?: string;
            };
          } | null;
        };
        const result = body.result;
        if (!result) return;
        applyAddressDetails(result.address);
        setLocation((old) =>
          old.address_line.trim()
            ? old
            : { ...old, address_line: result.display_name.slice(0, 255) },
        );
      } catch {
        // el marcador ya quedó colocado; la dirección se puede ajustar a mano
      }
    },
    [applyAddressDetails],
  );
  const requestCurrentPosition = useCallback(
    (silent = false) => {
      requestGeolocation(
        (position) => {
          setPoint(position);
          void reverseGeocode(position.latitude, position.longitude);
        },
        () => {
          if (!silent)
            setError('No pudimos obtener tu ubicación. Puedes marcarla manualmente en el mapa.');
        },
      );
    },
    [requestGeolocation, reverseGeocode],
  );
  // Al llegar al paso de dirección se intenta ubicar al usuario: si concede
  // permiso, el mapa queda sobre su posición real; si no, se mantiene el
  // país deducido de la zona horaria del dispositivo.
  useEffect(() => {
    if (stage !== 0 || !data || data.location || requestedPosition.current) return;
    requestedPosition.current = true;
    requestCurrentPosition(true);
  }, [stage, data, requestCurrentPosition]);
  async function save() {
    if (!token || !data || busy || editingPayment) return;
    setError('');
    setBusy(true);
    try {
      let endpoint = '';
      let body: unknown;
      if (stage === 0) {
        if (!point)
          throw Error('Selecciona la ubicación de la sucursal en el mapa o en los resultados.');
        if (!location.name.trim()) throw Error('Escribe el nombre de tu sucursal.');
        if (location.address_line.trim().length < 3)
          throw Error('Escribe una dirección de al menos 3 caracteres.');
        try {
          new Intl.DateTimeFormat('es', { timeZone: location.timezone }).format();
        } catch {
          throw Error('Selecciona una zona horaria válida para la sucursal.');
        }
        endpoint = 'address';
        body = {
          name: location.name,
          address_line: location.address_line,
          timezone: location.timezone,
          city: place.city || undefined,
          state: place.state || undefined,
          country: getCountryMapCenter(country).label,
          postal_code: place.postal_code || undefined,
          ...point,
        };
      } else if (stage === 1) {
        validateHours(hours);
        endpoint = 'opening';
        body = { business_hours: hours };
      } else if (stage === serviceStage) {
        if (!service.name.trim()) throw Error('Escribe el nombre de tu servicio.');
        endpoint = 'service';
        body = { ...service, details_only: true };
      } else if (stage === methodsStage) {
        endpoint = 'payment-methods';
        body = {};
      } else if (stage === pricingStage) {
        endpoint = 'service';
        body = service;
      } else if (stage === scheduleStage) {
        validateHours(schedule, hours);
        endpoint = 'schedule';
        body = { business_hours: schedule };
      } else if (stage === reviewStage) {
        await apiFetch('/business-setup/complete', { token, method: 'POST' });
        await refresh();
        router.replace('/dashboard');
        return;
      } else {
        if (!professional.myself && !professional.name.trim())
          throw Error('Escribe el nombre del profesional.');
        endpoint = 'professional';
        body = professional.myself
          ? { myself: true, name: user?.name, email: user?.email }
          : professional;
      }
      const next = await apiFetch<Setup>('/business-setup/' + endpoint, {
        token,
        method: 'PUT',
        body: JSON.stringify(body),
      });
      setData(next);
      if (stage === 1) setSchedule(hours);
      setStage(stage + 1);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo guardar. Tu progreso anterior se conserva.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <OnboardingLayout
      steps={['Cuenta', ...steps]}
      current={stage + 1}
      businessName={data?.name}
      busy={busy || editingPayment}
      onSelect={(index) => {
        setStage(index - 1);
        setError('');
      }}
      action={
        <button onClick={() => void logout()} className="text-sm underline underline-offset-4">
          Salir
        </button>
      }
    >
      {!data && !error && <p role="status">Recuperando tu configuración…</p>}
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-border-danger bg-surface-danger p-4 text-sm text-danger"
        >
          {error}
          {!data && (
            <button onClick={() => void load()} className="ml-2 underline">
              Reintentar
            </button>
          )}
        </div>
      )}
      {data && !data.can_configure && (
        <p role="status" className="mb-4 rounded-xl border border-border p-4">
          Necesitas cobertura vigente para continuar. Tu progreso está guardado.{' '}
          <Link className="underline" href="/billing">
            Revisar plan
          </Link>
        </p>
      )}
      {data && (
        <form
          onInvalidCapture={(event) => {
            const input = event.target as HTMLInputElement;
            const label =
              input.getAttribute('aria-label') ||
              input.closest('label')?.textContent?.trim() ||
              'este campo';
            const message = input.validity.valueMissing
              ? 'Completa ' + label + '.'
              : input.validity.typeMismatch
                ? 'Introduce un correo válido, por ejemplo nombre@correo.com.'
                : input.validity.rangeUnderflow || input.validity.rangeOverflow
                  ? 'Revisa ' +
                    label +
                    ': el valor debe estar entre ' +
                    input.min +
                    ' y ' +
                    input.max +
                    '.'
                  : 'Revisa el formato de ' + label + '.';
            input.setCustomValidity(message);
            setError(message);
          }}
          onInput={(event) => {
            const target = event.target as HTMLInputElement;
            if (target.setCustomValidity) target.setCustomValidity('');
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="min-w-0"
        >
          <fieldset
            key={stage}
            disabled={busy || !data.can_configure}
            className={styles.step + ' space-y-5'}
          >
            <legend
              ref={heading}
              tabIndex={-1}
              className="mb-3 text-2xl font-semibold outline-none"
            >
              {steps[stage]}
            </legend>
            <div className="flex items-center gap-4 border-b border-border-soft pb-5">
              <SetupIllustration
                kind={
                  stage === 0
                    ? 'location'
                    : stage === 1 || stage === scheduleStage
                      ? 'hours'
                      : stage === reviewStage
                        ? 'ready'
                        : stage === serviceStage || stage === methodsStage || stage === pricingStage
                          ? 'service'
                          : 'person'
                }
              />
              <p className="max-w-sm text-sm leading-relaxed text-muted">
                {stage === 0
                  ? 'Dale un lugar a tu negocio. Tus clientes sabrán exactamente dónde encontrarte.'
                  : stage === 1
                    ? 'Un horario que se adapte a ti. Elige una opción y ajusta lo que necesites.'
                    : stage === serviceStage
                      ? 'Empieza por lo que mejor haces. Después podrás ampliar tu catálogo.'
                      : stage === methodsStage
                        ? 'Elige cómo te pagarán y prepara los datos que necesitan tus clientes.'
                        : stage === pricingStage
                          ? 'Pon precio a tu servicio. Puedes ajustar el importe según la moneda y el método.'
                          : stage === scheduleStage
                            ? 'Ahora decide cuándo se pueden reservar tus servicios.'
                            : stage === reviewStage
                              ? 'Todo conectado: tu sucursal, tu servicio y una agenda lista para recibir clientes.'
                              : 'Elige a la primera persona que dará vida a tu agenda.'}
              </p>
            </div>
            {stage === 0 && (
              <>
                <p className="text-sm text-muted">
                  Indica la ubicación. En el siguiente paso elegiremos los horarios.
                </p>
                <label className="block text-sm">
                  Nombre de la sucursal
                  <input
                    required
                    maxLength={120}
                    className={inputClass}
                    value={location.name}
                    onChange={(e) => setLocation({ ...location, name: e.target.value })}
                  />
                </label>
                <label className="block text-sm">
                  Dirección
                  <input
                    required
                    minLength={3}
                    maxLength={255}
                    className={inputClass}
                    value={location.address_line}
                    onChange={(e) => {
                      setLocation({ ...location, address_line: e.target.value });
                      setPoint(null);
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={searching || location.address_line.trim().length < 3}
                  onClick={() => void search()}
                  className="rounded-xl border border-border px-4 py-2 text-sm"
                >
                  {searching ? 'Buscando…' : 'Buscar dirección'}
                </button>
                {results.length > 0 && (
                  <div className="max-h-64 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-surface p-2 shadow-theme-card">
                    <ul className="space-y-1.5">
                      {results.map((r, i) => (
                        <li key={i}>
                          <button
                            type="button"
                            className="w-full rounded-xl border border-border-soft p-3 text-left text-sm transition hover:bg-surface-soft focus:outline-accent"
                            onClick={() => {
                              setLocation({
                                ...location,
                                address_line: r.display_name.slice(0, 255),
                              });
                              setPoint({ latitude: Number(r.lat), longitude: Number(r.lon) });
                              applyAddressDetails(r.address);
                              setResults([]);
                            }}
                          >
                            {r.display_name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex flex-wrap items-end gap-3">
                  <label className="block flex-1 text-sm">
                    País
                    <CountrySelect value={country} onChange={changeCountry} />
                    <span className="mt-2 block text-xs text-muted">
                      Abrimos el mapa en tu país para que encirres la dirección más rápido. Si
                      cambias el país, vuelve a marcar la ubicación.
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={locating}
                    onClick={() => requestCurrentPosition()}
                    className="rounded-xl border border-border px-4 py-2 text-sm disabled:opacity-50"
                  >
                    {locating ? 'Ubicando…' : 'Usar mi ubicación'}
                  </button>
                </div>
                <LocationMap
                  latitude={point?.latitude ?? countryCenter.latitude}
                  longitude={point?.longitude ?? countryCenter.longitude}
                  zoom={point ? 16 : countryCenter.zoom}
                  onChange={(latitude, longitude) => setPoint({ latitude, longitude })}
                />
                <p className="text-xs text-muted">
                  {point
                    ? 'Ubicación seleccionada. Puedes ajustar el marcador.'
                    : 'Marca la ubicación real; el centro inicial del mapa no se guardará automáticamente.'}
                </p>
                <label className="block text-sm">
                  Zona horaria
                  <TimezoneSelect
                    value={location.timezone}
                    onChange={(timezone) => setLocation({ ...location, timezone })}
                  />
                  <span className="mt-2 block text-xs text-muted">
                    Elige la zona de la sucursal, aunque sea distinta a la de tu dispositivo.
                  </span>
                </label>
              </>
            )}
            {stage === 1 && (
              <HoursEditor title="Horario de apertura" hours={hours} onChange={setHours} />
            )}
            {data.model === 'TEAM' && stage === 2 && (
              <>
                <p className="text-sm text-muted">
                  Crea a la primera persona que atenderá citas. Este perfil no concede acceso
                  administrativo.
                </p>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="who"
                    checked={professional.myself}
                    onChange={() => setProfessional({ ...professional, myself: true })}
                  />
                  Yo también atiendo
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="who"
                    checked={!professional.myself}
                    onChange={() => setProfessional({ ...professional, myself: false })}
                  />
                  Otra persona
                </label>
                {!professional.myself && (
                  <>
                    <label className="block text-sm">
                      Nombre del profesional
                      <input
                        required
                        maxLength={120}
                        className={inputClass}
                        value={professional.name}
                        onChange={(e) => setProfessional({ ...professional, name: e.target.value })}
                      />
                    </label>
                    <label className="block text-sm">
                      Correo para avisos de citas
                      <input
                        required
                        type="email"
                        className={inputClass}
                        value={professional.email}
                        onChange={(e) =>
                          setProfessional({ ...professional, email: e.target.value })
                        }
                      />
                    </label>
                  </>
                )}
              </>
            )}
            {stage === serviceStage && (
              <>
                <p className="text-sm text-muted">
                  {data.model === 'SOLO_PROVIDER'
                    ? 'Te asignaremos este servicio automáticamente.'
                    : 'Este servicio quedará asignado al profesional del paso anterior.'}{' '}
                  Podrás añadir más servicios después.
                </p>
                <label className="block text-sm">
                  Nombre del servicio
                  <input
                    required
                    maxLength={120}
                    className={inputClass}
                    value={service.name}
                    onChange={(e) => setService({ ...service, name: e.target.value })}
                  />
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <label className="block text-sm">
                    Duración en minutos
                    <input
                      required
                      type="number"
                      min={5}
                      max={1440}
                      className={inputClass}
                      value={service.duration_minutes}
                      onChange={(e) =>
                        setService({ ...service, duration_minutes: Number(e.target.value) })
                      }
                    />
                  </label>
                </div>
                <label className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={service.requires_confirmation}
                    onChange={(e) =>
                      setService({ ...service, requires_confirmation: e.target.checked })
                    }
                  />
                  Quiero confirmar cada reserva antes de aceptarla
                </label>
                <p className="text-xs text-muted">
                  Una persona por reserva y una plaza por horario. Podrás ajustar la capacidad
                  después.
                </p>
              </>
            )}
            {stage === methodsStage && (
              <PaymentMethodsManager onEditingChange={setEditingPayment} cancelLabel="Volver" />
            )}
            {stage === pricingStage && (
              <ServicePaymentEditor
                setup
                price={service.price}
                currency={service.currency}
                prices={service.payment_prices}
                rates={service.payment_rates}
                onChange={(payment_prices, payment_rates) =>
                  setService((prev) => ({
                    ...prev,
                    payment_prices,
                    payment_rates,
                    price: Number(payment_prices[0]?.price ?? 0),
                    currency: payment_prices[0]?.currency ?? 'USD',
                  }))
                }
              />
            )}
            {stage === scheduleStage && (
              <>
                <p className="text-sm text-muted">
                  Confirma cuándo atenderá {data.employee?.name}. Las franjas deben quedar dentro de
                  la apertura de la sucursal.
                </p>
                <button
                  type="button"
                  className="rounded-xl border border-border px-4 py-2 text-sm"
                  onClick={() => setSchedule(hours)}
                >
                  Usar horario de apertura
                </button>
                <HoursEditor
                  title="Agenda del profesional"
                  hours={schedule}
                  onChange={setSchedule}
                />
              </>
            )}
            {stage === reviewStage && (
              <>
                <p className="text-sm text-muted">
                  Comprobamos disponibilidad real. No crearemos una cita de prueba ni consumiremos
                  tu cupo.
                </p>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <dt>Sucursal</dt>
                  <dd>{data.location?.name}</dd>
                  <dt>Profesional</dt>
                  <dd>{data.employee?.name}</dd>
                  <dt>Servicio</dt>
                  <dd>
                    {data.service?.name} · {data.service?.duration_minutes} min
                  </dd>
                  <dt>Precio</dt>
                  <dd>
                    {data.service?.price} {data.service?.currency}
                  </dd>
                </dl>
                {preview ? (
                  <div className="rounded-2xl bg-accent-soft p-4">
                    <p className="font-semibold">Hay horarios disponibles el {preview.date}</p>
                    <p className="mt-1 text-xs">Zona horaria: {preview.timezone}</p>
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {preview.slots.map((slot) => (
                        <li
                          key={slot.start_at_utc}
                          className="rounded-lg bg-surface px-3 py-2 text-sm"
                        >
                          {new Date(slot.start_at_utc).toLocaleTimeString('es', {
                            timeZone: preview.timezone,
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <button type="button" onClick={() => void inspect()} className="underline">
                    {busy ? 'Comprobando disponibilidad…' : 'Volver a comprobar disponibilidad'}
                  </button>
                )}
              </>
            )}
            <div
              hidden={editingPayment}
              className={
                editingPayment
                  ? 'hidden'
                  : 'flex flex-wrap justify-between gap-3 border-t border-border pt-5'
              }
            >
              {stage > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setStage(stage - 1);
                    setError('');
                  }}
                  className="rounded-xl border border-border px-4 py-3"
                >
                  Atrás
                </button>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={busy || (stage === reviewStage && !preview)}
                className={buttonClass}
              >
                {busy
                  ? 'Guardando…'
                  : stage === reviewStage
                    ? 'Abrir mi agenda'
                    : 'Guardar y continuar'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      <footer className="mt-5 flex flex-wrap gap-4 text-xs text-muted">
        <span>Tu progreso se guarda al continuar.</span>
        <Link href="/profile" className="underline">
          Seguridad de mi cuenta
        </Link>
        <Link href="/billing" className="underline">
          Plan y facturación
        </Link>
      </footer>
    </OnboardingLayout>
  );
}

function HoursEditor({
  title,
  hours,
  onChange,
}: {
  title: string;
  hours: BusinessHours;
  onChange: (hours: BusinessHours) => void;
}) {
  const [manual, setManual] = useState(false);
  const openDays = hours.filter((day) => day.is_open);
  const sameHours = openDays.every(
    (day) => JSON.stringify(day.intervals) === JSON.stringify(openDays[0]?.intervals),
  );
  function update(day: number, patch: Partial<BusinessHours[number]>) {
    onChange(hours.map((h) => (h.day_of_week === day ? { ...h, ...patch } : h)));
  }
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="sr-only">{title}</h2>
      <p className="text-sm text-muted">
        Empieza con un horario habitual. Puedes cambiar cada día y añadir descansos.
      </p>
      <div className="flex flex-wrap gap-2">
        {[
          {
            label: 'Lun–vie · 08:00–17:00',
            days: [1, 2, 3, 4, 5],
            intervals: [{ start: '08:00', end: '17:00' }],
          },
          {
            label: 'Lun–vie · 09:00–18:00',
            days: [1, 2, 3, 4, 5],
            intervals: [{ start: '09:00', end: '18:00' }],
          },
          {
            label: 'Lun–sáb · 09:00–19:00',
            days: [1, 2, 3, 4, 5, 6],
            intervals: [{ start: '09:00', end: '19:00' }],
          },
          {
            label: 'Jornada partida · 09–13 y 16–20',
            days: [1, 2, 3, 4, 5],
            intervals: [
              { start: '09:00', end: '13:00' },
              { start: '16:00', end: '20:00' },
            ],
          },
        ].map((preset) => (
          <button
            type="button"
            key={preset.label}
            aria-pressed={
              hours.length === 7 &&
              hours.every(
                (day) =>
                  day.is_open === preset.days.includes(day.day_of_week) &&
                  (!day.is_open ||
                    JSON.stringify(day.intervals) === JSON.stringify(preset.intervals)),
              )
            }
            className="rounded-full border border-border px-3 py-2 text-xs hover:border-accent hover:bg-surface-muted aria-pressed:border-accent aria-pressed:bg-surface-warning aria-pressed:text-warning focus-visible:outline-accent"
            onClick={() =>
              onChange(
                days.map((_, day_of_week) => ({
                  day_of_week,
                  is_open: preset.days.includes(day_of_week),
                  intervals: preset.days.includes(day_of_week)
                    ? preset.intervals.map((r) => ({ ...r }))
                    : [],
                })),
              )
            }
          >
            {preset.label}
          </button>
        ))}
      </div>
      <div role="status" className="rounded-2xl bg-surface-soft p-4 text-sm">
        <p className="font-medium">
          {openDays.length
            ? openDays.map((day) => days[day.day_of_week]).join(' · ')
            : 'Todavía no hay días abiertos'}
        </p>
        <p className="mt-1 text-muted">
          {sameHours
            ? openDays[0]?.intervals.map((r) => r.start + '–' + r.end).join(' y ')
            : 'Horario personalizado por día'}
        </p>
      </div>
      <button
        type="button"
        aria-expanded={manual}
        onClick={() => setManual(!manual)}
        className="rounded-xl border border-border px-4 py-3 text-sm"
      >
        {manual ? 'Ocultar ajustes manuales' : 'Personalizar días y franjas'}
      </button>
      {manual && (
        <div className="space-y-3">
          <button
            type="button"
            className="text-sm text-accent underline"
            onClick={() => {
              const monday = hours.find((h) => h.day_of_week === 1);
              if (monday)
                onChange(
                  hours.map((h) =>
                    h.day_of_week > 0 && h.day_of_week < 6
                      ? {
                          ...h,
                          is_open: monday.is_open,
                          intervals: monday.intervals.map((r) => ({ ...r })),
                        }
                      : h,
                  ),
                );
            }}
          >
            Copiar lunes a viernes
          </button>
          {hours.map((day) => (
            <div key={day.day_of_week} className="rounded-xl border border-border p-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={day.is_open}
                  onChange={(e) =>
                    update(day.day_of_week, {
                      is_open: e.target.checked,
                      intervals: e.target.checked
                        ? day.intervals.length
                          ? day.intervals
                          : [{ start: '09:00', end: '18:00' }]
                        : [],
                    })
                  }
                />
                {days[day.day_of_week]}
              </label>
              {day.is_open && (
                <div className="mt-2 space-y-2">
                  {day.intervals.map((range, index) => (
                    <div key={index} className="flex flex-wrap items-end gap-2">
                      <label className="min-w-0 flex-1 text-xs">
                        Desde
                        <input
                          aria-label={`${title} ${days[day.day_of_week]} inicio ${index + 1}`}
                          required
                          type="time"
                          value={range.start}
                          className={inputClass}
                          onChange={(e) =>
                            update(day.day_of_week, {
                              intervals: day.intervals.map((r, i) =>
                                i === index ? { ...r, start: e.target.value } : r,
                              ),
                            })
                          }
                        />
                      </label>
                      <label className="min-w-0 flex-1 text-xs">
                        Hasta
                        <input
                          aria-label={`${title} ${days[day.day_of_week]} fin ${index + 1}`}
                          required
                          type="time"
                          value={range.end}
                          className={inputClass}
                          onChange={(e) =>
                            update(day.day_of_week, {
                              intervals: day.intervals.map((r, i) =>
                                i === index ? { ...r, end: e.target.value } : r,
                              ),
                            })
                          }
                        />
                      </label>
                      {day.intervals.length > 1 && (
                        <button
                          type="button"
                          className="p-3 text-xs underline"
                          onClick={() =>
                            update(day.day_of_week, {
                              intervals: day.intervals.filter((_, i) => i !== index),
                            })
                          }
                        >
                          Quitar franja
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    className="text-xs underline"
                    onClick={() =>
                      update(day.day_of_week, {
                        intervals: [...day.intervals, { start: '19:00', end: '20:00' }],
                      })
                    }
                  >
                    Añadir franja
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
