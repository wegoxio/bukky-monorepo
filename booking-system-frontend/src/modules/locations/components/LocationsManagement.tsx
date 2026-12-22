'use client';
import { Building2 as PageIcon } from 'lucide-react';
import PageHeader from '@/modules/ui/PageHeader';
import { useCanConfigure } from '@/context/ProductAccessContext';

import { useAuth } from '@/context/AuthContext';
import EmptyState from '@/modules/ui/EmptyState';
import PhoneField from '@/modules/ui/PhoneField';
import DetailDialog from '@/modules/ui/DetailDialog';
import EditorTabs from '@/modules/ui/EditorTabs';
import WeeklyScheduleEditor, { scheduleError } from '@/modules/ui/WeeklyScheduleEditor';
import TimezoneSelect from '@/modules/ui/TimezoneSelect';
import TableStatsCard from '@/modules/ui/TableStatsCard';
import { PHONE_COUNTRY_OPTIONS } from '@/modules/phone/constants/phone-country-options';
import { getPhoneCountryOption, normalizePhoneDigits } from '@/modules/phone/utils/phone';
import {
  DEFAULT_COUNTRY_ISO2,
  findCountryIso2ByName,
  getCountryMapCenter,
} from '@/modules/locations/constants/country-centers';
import { detectResidenceCountryIso2 } from '@/modules/locations/utils/residence-country';
import type { BusinessHours, Location, LocationAssignments } from '@/types/location.types';
import {
  Building2,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Pencil,
  Search,
  Star,
  Store,
  UsersRound,
  Wrench,
  LoaderCircle,
  LocateFixed,
  MapPinned,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { locationsService } from '../services/locations.service';

const BukkyLocationMap = dynamic(() => import('./BukkyLocationMap'), {
  ssr: false,
  loading: () => <div className="h-[300px] animate-pulse rounded-2xl bg-accent-soft" />,
});

const DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const defaultHours: BusinessHours[] = DAYS.map((_, day) => ({
  day_of_week: day,
  is_open: day > 0 && day < 6,
  intervals: [{ start: '09:00', end: '18:00' }],
}));
type Geo = {
  display_name: string;
  lat: string;
  lon: string;
  address?: { city?: string; town?: string; state?: string; country?: string; postcode?: string };
};
type LocationForm = Omit<Location, 'id' | 'tenant_id' | 'slug' | 'latitude' | 'longitude'> & {
  latitude: number;
  longitude: number;
};
const emptyForm: LocationForm = {
  name: '',
  address_line: '',
  city: '',
  state: '',
  country: '',
  postal_code: '',
  latitude: 40.4168,
  longitude: -3.7038,
  timezone: 'Europe/Madrid',
  phone: '',
  whatsapp: '',
  email: '',
  arrival_instructions: '',
  is_primary: false,
  is_active: true,
  is_public: true,
  business_hours: defaultHours,
};

function detectPhoneCountry(value?: string | null): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed.startsWith('+')) return 'VE';
  return (
    [...PHONE_COUNTRY_OPTIONS]
      .sort((left, right) => right.dialCode.length - left.dialCode.length)
      .find((option) => trimmed.startsWith(option.dialCode))?.iso2 ?? 'VE'
  );
}

function getNationalPhone(value: string | null | undefined, countryIso2: string): string {
  const digits = normalizePhoneDigits(value ?? '');
  const dialDigits = normalizePhoneDigits(getPhoneCountryOption(countryIso2)?.dialCode ?? '');
  return value?.trim().startsWith('+') && digits.startsWith(dialDigits)
    ? digits.slice(dialDigits.length)
    : digits;
}

function buildInternationalPhone(countryIso2: string, nationalNumber: string): string {
  const digits = normalizePhoneDigits(nationalNumber);
  if (!digits) return '';
  const dialCode = getPhoneCountryOption(countryIso2)?.dialCode ?? '+58';
  return `${dialCode} ${digits}`;
}

export default function LocationsManagement({ tenantId }: { tenantId?: string }) {
  const { token } = useAuth();
  const canConfigure = useCanConfigure();
  const [section, setSection] = useState('general');
  const [savedForm, setSavedForm] = useState('');
  const [savedAssignments, setSavedAssignments] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Location[]>([]);
  const [editing, setEditing] = useState<Location | null>(null);
  const [assignments, setAssignments] = useState<LocationAssignments | null>(null);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Geo[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchAttempted, setSearchAttempted] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [locating, setLocating] = useState(false);
  const [mapZoom, setMapZoom] = useState(16);
  const [countryScope, setCountryScope] = useState(DEFAULT_COUNTRY_ISO2);
  const [phoneCountry, setPhoneCountry] = useState('VE');
  const [whatsappCountry, setWhatsappCountry] = useState('VE');
  const [form, setForm] = useState<LocationForm>(emptyForm);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError('');
    try {
      setItems(await locationsService.list(token, tenantId));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'No se pudieron cargar las sucursales.');
    } finally {
      setLoading(false);
    }
  }, [token, tenantId]);
  useEffect(() => void load(), [load]);
  const stats = useMemo(
    () => [
      { label: 'Sucursales', value: items.length },
      { label: 'Activas', value: items.filter((item) => item.is_active).length },
      { label: 'Públicas', value: items.filter((item) => item.is_public).length },
    ],
    [items],
  );

  const searchCountry = findCountryIso2ByName(form.country) ?? countryScope;

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (!open || normalizedQuery.length < 3 || normalizedQuery === form.address_line) {
      setSearching(false);
      if (normalizedQuery.length < 3) {
        setResults([]);
        setSearchAttempted(false);
        setSearchError('');
      }
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    setSearchError('');
    setSearchAttempted(false);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: normalizedQuery,
          country: searchCountry,
        });
        const response = await fetch(`/api/geocoding?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const payload = (await response.json()) as { results?: Geo[] };
        setResults(payload.results ?? []);
        setSearchAttempted(true);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setResults([]);
          setSearchError(
            'No pudimos consultar el buscador. Revisa tu conexión e intenta de nuevo.',
          );
          setSearchAttempted(true);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 550);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [form.address_line, open, query, searchCountry]);
  function chooseAddress(result: Geo) {
    setForm((current) => ({
      ...current,
      address_line: result.display_name,
      latitude: Number(result.lat),
      longitude: Number(result.lon),
      city: result.address?.city ?? result.address?.town ?? '',
      state: result.address?.state ?? '',
      country: result.address?.country ?? '',
      postal_code: result.address?.postcode ?? '',
    }));
    setQuery(result.display_name);
    setResults([]);
    setSearchAttempted(false);
    setSearchError('');
  }
  async function chooseCoordinates(latitude: number, longitude: number) {
    setForm((current) => ({ ...current, latitude, longitude }));
    setMapZoom(16);
    try {
      const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude) });
      const response = await fetch(`/api/geocoding?${params}`);
      if (!response.ok) throw new Error();
      const payload = (await response.json()) as { result?: Geo | null };
      if (payload.result) chooseAddress(payload.result);
    } catch {
      toast.error('El punto cambió, pero no pudimos obtener su dirección exacta.');
    }
  }
  function useCurrentLocation() {
    if (!navigator.geolocation) {
      toast.error('Este dispositivo no permite obtener la ubicación.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void chooseCoordinates(position.coords.latitude, position.coords.longitude).finally(() =>
          setLocating(false),
        );
      },
      (error) => {
        setLocating(false);
        toast.error(
          error.code === error.PERMISSION_DENIED
            ? 'Permite el acceso a tu ubicación desde el navegador para usar esta opción.'
            : 'No pudimos determinar tu ubicación actual.',
        );
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }
  async function start(item?: Location) {
    setSection('general');
    setSavedForm('');
    setSavedAssignments('');
    setAssignments(null);
    setResults([]);
    setSearchAttempted(false);
    setSearchError('');
    if (!item) {
      const detected = detectResidenceCountryIso2();
      const center = getCountryMapCenter(detected);
      const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      setEditing(null);
      setCountryScope(detected);
      setPhoneCountry('VE');
      setWhatsappCountry('VE');
      setForm({
        ...emptyForm,
        latitude: center.latitude,
        longitude: center.longitude,
        country: center.label,
        timezone: center.timezones.includes(browserTimezone)
          ? browserTimezone
          : (center.timezones[0] ?? emptyForm.timezone),
        business_hours: defaultHours.map((hour) => ({
          ...hour,
          intervals: hour.intervals.map((interval) => ({ ...interval })),
        })),
      });
      setMapZoom(center.zoom);
      setQuery('');
      setOpen(true);
      return;
    }
    setEditing(item);
    setCountryScope(findCountryIso2ByName(item.country) ?? detectResidenceCountryIso2());
    setPhoneCountry(detectPhoneCountry(item.phone));
    setWhatsappCountry(detectPhoneCountry(item.whatsapp));
    setForm({
      name: item.name,
      address_line: item.address_line,
      city: item.city ?? '',
      state: item.state ?? '',
      country: item.country ?? '',
      postal_code: item.postal_code ?? '',
      latitude: Number(item.latitude),
      longitude: Number(item.longitude),
      timezone: item.timezone,
      phone: item.phone ?? '',
      whatsapp: item.whatsapp ?? '',
      email: item.email ?? '',
      arrival_instructions: item.arrival_instructions ?? '',
      is_primary: item.is_primary,
      is_active: item.is_active,
      is_public: item.is_public,
      business_hours: item.business_hours.length ? item.business_hours : defaultHours,
    });
    setQuery(item.address_line);
    setMapZoom(16);
    setOpen(true);
    if (token)
      try {
        setAssignments(await locationsService.assignments(item.id, token, tenantId));
      } catch {
        toast.error('No se pudieron cargar las asignaciones.');
      }
  }
  useEffect(() => {
    if (open && !savedForm) setSavedForm(JSON.stringify(form));
  }, [open, form, savedForm]);
  useEffect(() => {
    if (assignments && !savedAssignments) setSavedAssignments(JSON.stringify(assignments));
  }, [assignments, savedAssignments]);
  const dirty =
    Boolean(savedForm && savedForm !== JSON.stringify(form)) ||
    Boolean(assignments && savedAssignments && savedAssignments !== JSON.stringify(assignments));
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!token || !form.name.trim() || !form.address_line.trim()) {
      setSection(!form.name.trim() ? 'general' : 'location');
      return toast.error(
        !form.name.trim()
          ? 'Escribe el nombre de la sucursal.'
          : 'Selecciona la dirección de la sucursal en el mapa o buscador.',
      );
    }
    if (scheduleError(form.business_hours)) {
      setSection('hours');
      return toast.error(scheduleError(form.business_hours));
    }
    if (!canConfigure || busy) return;
    setBusy(true);
    try {
      if (editing) await locationsService.update(editing.id, form, token, tenantId);
      else await locationsService.create(form, token, tenantId);
      toast.success(editing ? 'Sucursal actualizada.' : 'Sucursal creada.');
      setSavedForm(JSON.stringify(form));
      if (!assignments || savedAssignments === JSON.stringify(assignments)) setOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar la sucursal.');
    } finally {
      setBusy(false);
    }
  }
  async function saveAssignments() {
    if (!token || !editing || !assignments || busy || !canConfigure) return;
    setBusy(true);
    try {
      const updated = await locationsService.updateAssignments(
        editing.id,
        { service_ids: assignments.service_ids, employee_ids: assignments.employee_ids },
        token,
        tenantId,
      );
      setAssignments(updated);
      setSavedAssignments(JSON.stringify(updated));
      toast.success('Asignaciones guardadas. Los datos y horarios se guardan por separado.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se guardaron las asignaciones.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="operational-view space-y-5">
      <PageHeader
        title="Sucursales"
        description="Organiza ubicaciones, contacto, horarios y capacidad operativa de cada sede."
        icon={PageIcon}
        actions={
          <button
            type="button"
            onClick={() => void start()}
            disabled={!canConfigure}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent px-5 font-semibold text-accent-text shadow-theme-accent"
          >
            <Plus className="h-4 w-4" />
            Nueva sucursal
          </button>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {stats.map((stat) => (
          <TableStatsCard key={stat.label} {...stat} icon={PageIcon} />
        ))}
      </div>
      {loading ? (
        <div
          role="status"
          className="h-48 animate-pulse rounded-xl bg-surface"
          aria-label="Cargando sucursales"
        />
      ) : loadError ? (
        <div role="alert">
          {loadError}
          <button className="ui-button ml-3" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Crea tu primera sucursal"
          description="Define su ubicación, horario y equipo para empezar a operar por sede."
          action={
            <button
              type="button"
              onClick={() => void start()}
              disabled={!canConfigure}
              className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-text"
            >
              Nueva sucursal
            </button>
          }
        />
      ) : (
        <section className="rounded-xl border border-border bg-surface p-5">
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-fg-strong">Directorio de sucursales</h2>
            <p className="mt-1 text-sm text-muted">
              Consulta ubicación, contacto, visibilidad y estado operativo de cada sede.
            </p>
          </div>

          <div className="space-y-3 md:hidden">
            {items.map((item) => (
              <article
                key={item.id}
                className="rounded-3xl border border-border-soft bg-surface p-4 shadow-theme-row"
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                    <Building2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-fg-strong">{item.name}</h3>
                      {item.is_primary ? <Badge tone="accent">Principal</Badge> : null}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">
                      {item.address_line || 'Dirección pendiente de configurar'}
                    </p>
                  </div>
                  <Badge tone={item.is_active ? 'success' : 'danger'}>
                    {item.is_active ? 'Activa' : 'Inactiva'}
                  </Badge>
                </div>
                <div className="mt-4 grid gap-2 text-xs text-fg-secondary">
                  <span className="inline-flex items-center gap-2">
                    <Phone className="h-4 w-4 text-muted" />
                    {item.phone || 'Sin teléfono'}
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <MessageCircle className="h-4 w-4 text-muted" />
                    {item.whatsapp || 'Sin WhatsApp'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void start(item)}
                  disabled={!canConfigure}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border-strong px-3 py-2.5 text-sm font-semibold text-fg transition hover:border-accent hover:text-accent"
                >
                  <Pencil className="h-4 w-4" />
                  Gestionar sucursal
                </button>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[980px] border-separate border-spacing-y-3 text-left text-sm">
              <thead>
                <tr className="text-muted">
                  <th className="px-4 pb-2 font-medium">Sucursal</th>
                  <th className="px-4 pb-2 font-medium">Dirección</th>
                  <th className="px-4 pb-2 font-medium">Contacto</th>
                  <th className="px-4 pb-2 font-medium">Visibilidad</th>
                  <th className="px-4 pb-2 font-medium">Estado</th>
                  <th className="px-4 pb-2 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="text-primary shadow-theme-row">
                    <td className="rounded-l-[24px] border-y border-l border-border-soft bg-surface px-4 py-4">
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                          <Building2 className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-fg-strong">{item.name}</p>
                          <p className="mt-1 text-xs text-muted">
                            {item.is_primary ? 'Sucursal principal' : 'Sucursal adicional'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-[360px] border-y border-border-soft bg-surface px-4 py-4">
                      <div className="flex items-start gap-2 text-fg-secondary">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                        <span className="line-clamp-2">
                          {item.address_line || 'Dirección pendiente de configurar'}
                        </span>
                      </div>
                    </td>
                    <td className="border-y border-border-soft bg-surface px-4 py-4">
                      <div className="space-y-1.5 text-xs text-fg-secondary">
                        <p className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-muted" />
                          {item.phone || 'Sin teléfono'}
                        </p>
                        <p className="flex items-center gap-2">
                          <MessageCircle className="h-3.5 w-3.5 text-muted" />
                          {item.whatsapp || 'Sin WhatsApp'}
                        </p>
                      </div>
                    </td>
                    <td className="border-y border-border-soft bg-surface px-4 py-4">
                      <div className="flex flex-wrap gap-2">
                        {item.is_primary ? <Badge tone="accent">Principal</Badge> : null}
                        <span
                          className={`rounded-full px-3 py-1.5 text-xs font-medium ${item.is_public ? 'bg-accent-soft text-accent' : 'bg-surface-muted text-neutral'}`}
                        >
                          {item.is_public ? 'Pública' : 'Privada'}
                        </span>
                      </div>
                    </td>
                    <td className="border-y border-border-soft bg-surface px-4 py-4">
                      <Badge tone={item.is_active ? 'success' : 'danger'}>
                        {item.is_active ? 'Activa' : 'Inactiva'}
                      </Badge>
                    </td>
                    <td className="rounded-r-[24px] border-y border-r border-border-soft bg-surface px-4 py-4">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => void start(item)}
                          disabled={!canConfigure}
                          className="inline-flex items-center gap-2 rounded-xl border border-border-strong px-3 py-2 text-xs font-semibold text-fg transition hover:border-accent hover:bg-accent-soft hover:text-accent"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Gestionar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {open && (
        <DetailDialog
          wide
          dirty={dirty}
          busy={busy}
          title={editing ? editing.name : 'Nueva sucursal'}
          onClose={() => setOpen(false)}
        >
          <EditorTabs
            value={section}
            onChange={setSection}
            items={[
              { value: 'general', label: 'Información' },
              { value: 'location', label: 'Ubicación y contacto' },
              { value: 'hours', label: 'Horarios' },
              ...(editing
                ? [
                    { value: 'services', label: 'Servicios' },
                    { value: 'employees', label: 'Profesionales' },
                  ]
                : []),
            ]}
          />
          <form noValidate onSubmit={save}>
            <div className="space-y-5">
              <section hidden={section !== 'general'} className="space-y-5">
                {' '}
                <LabeledInput
                  id="location-name"
                  label="Nombre de la sucursal"
                  value={form.name}
                  onChange={(value) => setForm({ ...form, name: value })}
                  placeholder="Ej: Las Mercedes"
                  required
                />
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <ToggleCard
                    icon={Star}
                    label="Sucursal principal"
                    description="Será la referencia predeterminada del negocio."
                    checked={form.is_primary}
                    onChange={(value) => setForm({ ...form, is_primary: value })}
                  />
                  <ToggleCard
                    icon={Store}
                    label="Visible al público"
                    description="Aparecerá durante la reserva del cliente."
                    checked={form.is_public}
                    onChange={(value) => setForm({ ...form, is_public: value })}
                  />
                  <ToggleCard
                    icon={Building2}
                    label="Sucursal activa"
                    description="Permite agenda y operación en esta ubicación."
                    checked={form.is_active}
                    onChange={(value) => setForm({ ...form, is_active: value })}
                  />
                </div>
              </section>
              <div
                hidden={section !== 'location'}
                className="grid gap-5 lg:grid-cols-[1.05fr_.95fr]"
              >
                <section className="space-y-4">
                  <SectionTitle
                    icon={Store}
                    title="Ubicación"
                    text="La dirección se selecciona desde el buscador para evitar coordenadas incorrectas."
                  />
                  <div className="relative">
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="location-search"
                        className="text-sm font-medium text-fg-label"
                      >
                        Buscar dirección
                      </label>
                      <button
                        type="button"
                        onClick={useCurrentLocation}
                        disabled={locating}
                        className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-accent transition hover:bg-accent-soft disabled:opacity-60"
                      >
                        {locating ? (
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                        ) : (
                          <LocateFixed className="h-4 w-4" />
                        )}
                        {locating ? 'Obteniendo ubicación…' : 'Usar mi ubicación'}
                      </button>
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        id="location-search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
                        className="h-12 min-w-0 flex-1 rounded-2xl border border-border bg-surface px-4 text-sm outline-none focus:border-accent"
                        placeholder="Calle, edificio, ciudad..."
                      />
                      <span
                        className={`grid h-12 w-12 place-items-center rounded-2xl transition ${searching ? 'bg-accent-soft text-accent' : 'bg-accent text-accent-text'}`}
                        aria-label={searching ? 'Buscando direcciones' : 'Búsqueda automática'}
                      >
                        {searching ? (
                          <LoaderCircle className="h-5 w-5 animate-spin" />
                        ) : (
                          <Search className="h-5 w-5" />
                        )}
                      </span>
                    </div>
                    <div className="mt-2 flex min-h-7 items-center justify-between text-xs text-muted">
                      <span>
                        {searching
                          ? 'Consultando calles, comercios y puntos de referencia…'
                          : searchError
                            ? searchError
                            : query.trim().length < 3
                              ? 'Escribe al menos 3 caracteres.'
                              : searchAttempted && !results.length
                                ? 'No encontramos coincidencias. Prueba con calle, sector y ciudad.'
                                : `Búsqueda automática en ${getCountryMapCenter(searchCountry).label}.`}
                      </span>
                      <span className="rounded-full bg-accent-soft px-2.5 py-1 font-semibold text-accent">
                        {searchCountry}
                      </span>
                    </div>
                    {results.length ? (
                      <div className="absolute z-20 mt-2 max-h-72 w-full overflow-y-auto overscroll-contain rounded-2xl border border-border bg-surface shadow-theme-modal">
                        {results.map((result) => (
                          <button
                            type="button"
                            key={`${result.lat}-${result.lon}`}
                            onClick={() => chooseAddress(result)}
                            className="flex w-full gap-3 border-b border-border-soft p-3 text-left text-sm transition last:border-0 hover:bg-surface-soft"
                          >
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                            <span>{result.display_name}</span>
                          </button>
                        ))}
                      </div>
                    ) : searchAttempted && !searching && query.trim().length >= 3 ? (
                      <div className="absolute z-20 mt-2 w-full rounded-2xl border border-border bg-surface p-4 shadow-theme-modal">
                        <div className="flex gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                            <MapPinned className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-fg-strong">
                              Sin resultados exactos
                            </p>
                            <p className="mt-1 text-xs leading-5 text-muted">
                              Incluye calle o avenida, sector, municipio y estado; también puedes
                              usar tu ubicación actual y ajustar el marcador.
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                  <LabeledArea
                    id="arrival"
                    label="Indicaciones para llegar"
                    value={form.arrival_instructions ?? ''}
                    onChange={(value) => setForm({ ...form, arrival_instructions: value })}
                    placeholder="Piso, punto de referencia, estacionamiento..."
                  />
                </section>
                <section className="space-y-4 rounded-[24px] border border-border bg-surface-panel p-5">
                  <SectionTitle
                    icon={MapPin}
                    title="Confirmación en el mapa"
                    text={
                      form.address_line
                        ? 'Verifica que el marcador corresponda con la entrada de la sucursal.'
                        : 'Busca una dirección o navega por el mapa y marca la entrada exacta.'
                    }
                  />
                  {section === 'location' && (
                    <BukkyLocationMap
                      latitude={form.latitude}
                      longitude={form.longitude}
                      zoom={mapZoom}
                      onChange={(latitude, longitude) =>
                        void chooseCoordinates(latitude, longitude)
                      }
                    />
                  )}
                  <p className="rounded-2xl bg-surface-soft px-4 py-3 text-sm text-muted">
                    {form.address_line || 'Ninguna dirección seleccionada'}
                  </p>
                </section>
              </div>

              <section hidden={section !== 'location'} className="space-y-4">
                <SectionTitle
                  icon={MessageCircle}
                  title="Contacto"
                  text="Información específica que recibirá el cliente al reservar en esta sede."
                />
                <TimezoneSelect
                  value={form.timezone}
                  onChange={(timezone) => setForm({ ...form, timezone })}
                />
                <div className="mt-4">
                  <PhoneField
                    idPrefix="location-phone"
                    label="Teléfono de la sucursal"
                    countryIso2={phoneCountry}
                    nationalNumber={getNationalPhone(form.phone, phoneCountry)}
                    onCountryChange={(country) => {
                      const nationalNumber = getNationalPhone(form.phone, phoneCountry);
                      setPhoneCountry(country);
                      setForm((current) => ({
                        ...current,
                        phone: buildInternationalPhone(country, nationalNumber),
                      }));
                    }}
                    onNationalNumberChange={(number) =>
                      setForm((current) => ({
                        ...current,
                        phone: buildInternationalPhone(phoneCountry, number),
                      }))
                    }
                    onClear={() => setForm((current) => ({ ...current, phone: '' }))}
                    placeholder="2121234567 o 4121234567"
                    helperText="Admite números fijos y móviles. Selecciona el país e ingresa el número con código de área."
                    inputClassName="bg-surface border-border focus:border-accent outline-none"
                  />
                  <PhoneField
                    idPrefix="location-whatsapp"
                    label="WhatsApp de la sucursal"
                    countryIso2={whatsappCountry}
                    nationalNumber={getNationalPhone(form.whatsapp, whatsappCountry)}
                    onCountryChange={(country) => {
                      const nationalNumber = getNationalPhone(form.whatsapp, whatsappCountry);
                      setWhatsappCountry(country);
                      setForm((current) => ({
                        ...current,
                        whatsapp: buildInternationalPhone(country, nationalNumber),
                      }));
                    }}
                    onNationalNumberChange={(number) =>
                      setForm((current) => ({
                        ...current,
                        whatsapp: buildInternationalPhone(whatsappCountry, number),
                      }))
                    }
                    onClear={() => setForm((current) => ({ ...current, whatsapp: '' }))}
                    helperText="El prefijo internacional se guardará junto al número para enlaces y comunicaciones."
                    inputClassName="bg-surface border-border focus:border-accent outline-none"
                  />
                </div>
              </section>

              <section hidden={section !== 'hours'}>
                <WeeklyScheduleEditor
                  value={form.business_hours}
                  onChange={(business_hours) => setForm({ ...form, business_hours })}
                />
              </section>
              {editing && assignments ? (
                <section
                  hidden={!['services', 'employees'].includes(section)}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <SectionTitle
                      icon={Wrench}
                      title="Capacidad operativa"
                      text="Selecciona qué servicios y profesionales pueden operar en esta sucursal."
                    />
                  </div>
                  <div className="mt-4">
                    {section === 'services' && (
                      <AssignmentList
                        title="Servicios"
                        icon={Wrench}
                        items={assignments.services}
                        selected={assignments.service_ids}
                        onChange={(ids) => setAssignments({ ...assignments, service_ids: ids })}
                      />
                    )}
                    {section === 'employees' && (
                      <AssignmentList
                        title="Profesionales"
                        icon={UsersRound}
                        items={assignments.employees}
                        selected={assignments.employee_ids}
                        onChange={(ids) => setAssignments({ ...assignments, employee_ids: ids })}
                      />
                    )}
                  </div>
                </section>
              ) : editing && ['services', 'employees'].includes(section) ? (
                <div role="status" className="space-y-3">
                  <p>Las asignaciones todavía no están disponibles.</p>
                  <button type="button" className="ui-button" onClick={() => void start(editing)}>
                    Volver a cargar sucursal
                  </button>
                </div>
              ) : null}
            </div>
            <footer className="editor-footer">
              <p className="mr-auto text-xs text-muted">
                {['services', 'employees'].includes(section)
                  ? 'Guarda servicios y profesionales asignados. No modifica datos ni horarios.'
                  : 'Guarda datos, ubicación y horarios. Las asignaciones se guardan en su sección.'}
              </p>
              {['services', 'employees'].includes(section) ? (
                <button
                  type="button"
                  className="ui-primary"
                  disabled={busy || !canConfigure || !assignments}
                  onClick={() => void saveAssignments()}
                >
                  {busy ? 'Guardando…' : 'Guardar asignaciones'}
                </button>
              ) : (
                <button className="ui-primary" disabled={busy || !canConfigure}>
                  {busy ? 'Guardando…' : editing ? 'Guardar datos y horarios' : 'Crear sucursal'}
                </button>
              )}
            </footer>
          </form>
        </DetailDialog>
      )}
    </div>
  );
}

function Badge({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: 'accent' | 'success' | 'danger';
}) {
  const colors =
    tone === 'success'
      ? 'bg-success/10 text-success'
      : tone === 'danger'
        ? 'bg-danger/10 text-danger'
        : 'bg-accent-soft text-accent';
  return <span className={`rounded-full px-3 py-1 text-xs font-medium ${colors}`}>{children}</span>;
}
function SectionTitle({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof Store;
  title: string;
  text: string;
}) {
  return (
    <div className="flex gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
        <Icon className="h-4 w-4" />
      </span>
      <div>
        <h3 className="font-semibold text-fg-strong">{title}</h3>
        <p className="mt-0.5 text-sm text-muted">{text}</p>
      </div>
    </div>
  );
}
function LabeledInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label htmlFor={id} className="block text-sm font-medium text-fg-label">
      {label}
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        className="mt-2 h-12 w-full rounded-2xl border border-border bg-surface px-4 text-sm outline-none focus:border-accent"
      />
    </label>
  );
}
function LabeledArea({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label htmlFor={id} className="block text-sm font-medium text-fg-label">
      {label}
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="mt-2 min-h-24 w-full resize-none rounded-2xl border border-border bg-surface p-4 text-sm outline-none focus:border-accent"
      />
    </label>
  );
}
function ToggleCard({
  icon: Icon,
  label,
  description,
  checked,
  onChange,
}: {
  icon: typeof Star;
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${checked ? 'border-accent bg-accent-soft' : 'border-border bg-surface'}`}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface text-accent">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block text-sm">{label}</strong>
        <span className="mt-1 block text-xs text-muted">{description}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 accent-[var(--accent)]"
      />
    </label>
  );
}
function AssignmentList({
  title,
  icon: Icon,
  items,
  selected,
  onChange,
}: {
  title: string;
  icon: typeof Wrench;
  items: Array<{ id: string; name: string; is_active: boolean }>;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [filter, setFilter] = useState('');
  return (
    <section>
      <h3 className="flex items-center justify-between text-sm font-semibold">
        <span className="inline-flex items-center gap-2">
          <Icon className="h-4 w-4 text-accent" />
          {title}
        </span>
        <span className="text-muted">{selected.length} seleccionados</span>
      </h3>
      {items.length > 6 && (
        <input
          className="ui-input mt-3"
          aria-label={`Buscar ${title}`}
          placeholder={`Buscar ${title.toLowerCase()}`}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <div className="mt-2 max-h-56 space-y-2 overflow-y-auto">
        {items.length ? (
          items
            .filter((item) => item.name.toLowerCase().includes(filter.toLowerCase()))
            .map((item) => (
              <label
                key={item.id}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition ${selected.includes(item.id) ? 'border-accent bg-accent-soft' : 'border-border-soft hover:bg-surface-soft'}`}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...selected, item.id]
                        : selected.filter((id) => id !== item.id),
                    )
                  }
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span className="flex-1 truncate text-sm font-medium">{item.name}</span>
                {!item.is_active ? <span className="text-xs text-muted">Inactivo</span> : null}
              </label>
            ))
        ) : (
          <p className="p-3 text-sm text-muted">No hay elementos disponibles.</p>
        )}
      </div>
    </section>
  );
}
