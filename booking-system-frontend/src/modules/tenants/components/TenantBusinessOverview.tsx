'use client';
import OperatingModelPanel from './OperatingModelPanel';

import { useAuth } from '@/context/AuthContext';
import { tenantsService } from '@/modules/tenants/services/tenants.service';
import TableSkeleton from '@/modules/ui/TableSkeleton';
import EmptyState from '@/modules/ui/EmptyState';
import type { TenantBusinessOverview as TenantBusinessOverviewType } from '@/types/tenant.types';
import {
  ArrowLeft,
  ArrowUpRight,
  Activity,
  Building2,
  CalendarClock,
  CalendarX2,
  Check,
  CheckCircle2,
  Clipboard,
  ExternalLink,
  ReceiptText,
  RefreshCw,
  Settings2,
  ShieldCheck,
  UserRound,
  UserPlus,
  Users,
  WalletCards,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import * as QRCode from 'qrcode';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import type { LucideIcon } from 'lucide-react';
import LocationsManagement from '@/modules/locations/components/LocationsManagement';

type Props = { tenantId: string };

const APP_DOMAIN = process.env.NEXT_PUBLIC_APP_DOMAIN?.trim().replace(/\/+$/, '') ?? '';

function formatDate(value: string | null) {
  if (!value) return 'Nunca';
  return new Date(value).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
}

function statusLabel(status: string) {
  return (
    (
      {
        PENDING: 'Pendiente',
        CONFIRMED: 'Confirmada',
        IN_PROGRESS: 'En progreso',
        COMPLETED: 'Completada',
        CANCELLED: 'Cancelada',
        NO_SHOW: 'No asistió',
      } as Record<string, string>
    )[status] ?? status
  );
}

export default function TenantBusinessOverview({ tenantId }: Props) {
  const { token } = useAuth();
  const [data, setData] = useState<TenantBusinessOverviewType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [modeOpen, setModeOpen] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      setData(await tenantsService.getBusinessOverview(tenantId, token));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar el negocio.');
    } finally {
      setLoading(false);
    }
  }, [tenantId, token]);

  useEffect(() => void load(), [load]);

  const publicUrl = useMemo(() => {
    if (!data) return '';
    if (APP_DOMAIN) return `${APP_DOMAIN}${data.public_booking.path}`;
    if (typeof window !== 'undefined')
      return `${window.location.origin}${data.public_booking.path}`;
    return data.public_booking.path;
  }, [data]);

  useEffect(() => {
    if (!publicUrl) return;
    void QRCode.toDataURL(publicUrl, { width: 220, margin: 1 })
      .then(setQrCode)
      .catch(() => setQrCode(''));
  }, [publicUrl]);

  if (loading) return <TableSkeleton />;
  if (!data)
    return (
      <div className="rounded-3xl border border-border-danger bg-surface-danger p-6 text-danger">
        {error || 'Negocio no encontrado.'}
      </div>
    );

  const { tenant, operational_summary: summary, configuration_health: health } = data;
  const healthItems = [
    [
      'Alta inicial completada o no requerida',
      !tenant.setup_required || Boolean(tenant.setup_completed_at),
    ],
    ['Plan vigente', health.has_commercial_coverage],
    ['Cupo para nuevas reservas', health.has_booking_quota],
    [
      'Sucursal pública con servicio, forma de pago, profesional y horario',
      health.has_public_location_assignments,
    ],
    ['Administrador asignado', health.has_administrator],
    ['Profesional activo', health.has_active_employee],
    ['Servicio activo', health.has_active_service],
    ['Forma de pago utilizable', health.has_payment_method],
    ['Horario configurado', health.has_schedule],
    ['Contacto público', health.has_public_contact],
    ['Identidad visual', health.has_branding],
  ] as const;
  const statCards: Array<{ label: string; value: string | number; icon: LucideIcon }> = [
    { label: 'Citas totales', value: summary.bookings, icon: CalendarClock },
    { label: 'Clientes', value: summary.customers, icon: Users },
    { label: 'Completadas', value: summary.completed_bookings, icon: CheckCircle2 },
    {
      label: 'Ingresos operacionales',
      value:
        summary.operational_revenue
          .map((entry) => `${entry.total} ${entry.currency}`)
          .join(' · ') || '0',
      icon: WalletCards,
    },
  ];

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/tenants"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-fg"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a negocios
        </Link>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium"
        >
          <RefreshCw className="h-4 w-4" />
          Actualizar
        </button>
      </div>

      <header className="rounded-[28px] border border-card-border bg-gradient-to-br from-surface-warm to-surface-soft p-6 shadow-theme-card">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="flex items-start gap-4">
            <div className="grid h-14 w-14 place-items-center rounded-2xl bg-accent text-accent-text">
              <Building2 className="h-7 w-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-3xl font-semibold text-fg-strong">{tenant.name}</h1>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${tenant.is_active && !(tenant.setup_required && !tenant.setup_completed_at) ? 'bg-surface-success text-success' : 'bg-surface-danger text-danger'}`}
                >
                  {!tenant.is_active
                    ? 'Deshabilitado'
                    : tenant.setup_required && !tenant.setup_completed_at
                      ? 'Alta pendiente'
                      : 'Habilitado'}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${health.ready_for_public_booking ? 'bg-surface-success text-success' : 'bg-surface-warning text-warning'}`}
                >
                  {health.ready_for_public_booking
                    ? 'Listo para reservas'
                    : 'Configuración incompleta'}
                </span>
              </div>
              <p className="mt-2 text-sm text-muted">
                {tenant.slug} · Creado {formatDate(tenant.created_at)}
              </p>
              <p className="mt-1 text-sm text-muted">
                Última actividad: {formatDate(summary.last_activity_at)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/billing?tenant_id=${tenant.id}`}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium"
            >
              <WalletCards className="h-4 w-4" />
              Plan y facturación
            </Link>
            <Link
              href={`/bookings?tenant_id=${tenant.id}`}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium"
            >
              <CalendarClock className="h-4 w-4" />
              Conciliar citas
            </Link>
            <Link
              href={`/audit-logs?tenant_id=${tenant.id}`}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium"
            >
              <ReceiptText className="h-4 w-4" />
              Actividad
            </Link>
          </div>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map(({ label, value, icon: Icon }) => (
          <article
            key={label}
            className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row"
          >
            <Icon className="h-5 w-5 text-accent" />
            <p className="mt-4 text-2xl font-semibold text-fg-strong">{value}</p>
            <p className="mt-1 text-sm text-muted">{label}</p>
          </article>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_0.65fr]">
        <section className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-accent" />
            <h2 className="text-lg font-semibold text-fg-strong">Salud de configuración</h2>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {healthItems.map(([label, ready]) => (
              <div
                key={label}
                className="flex items-center justify-between rounded-2xl bg-surface-soft p-4"
              >
                <span className="text-sm font-medium">{label}</span>
                {ready ? (
                  <Check className="h-5 w-5 text-success" />
                ) : (
                  <XCircle className="h-5 w-5 text-warning" />
                )}
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row">
          <div className="flex items-center gap-2">
            <ExternalLink className="h-5 w-5 text-accent" />
            <h2 className="text-lg font-semibold text-fg-strong">Reserva pública</h2>
          </div>
          {data.public_booking.enabled ? (
            <>
              {qrCode ? (
                <Image
                  src={qrCode}
                  alt="QR de reservas"
                  width={128}
                  height={128}
                  unoptimized
                  className="mx-auto mt-4 rounded-xl"
                />
              ) : null}
              <p className="mt-3 break-all rounded-xl bg-surface-soft p-3 text-xs text-muted">
                {publicUrl}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(publicUrl)
                      .then(() => toast.success('Enlace copiado.'))
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <Clipboard className="h-4 w-4" />
                  Copiar
                </button>
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2 text-sm font-medium text-accent-text"
                >
                  <ExternalLink className="h-4 w-4" />
                  Abrir
                </a>
              </div>
            </>
          ) : (
            <p className="mt-4 rounded-xl bg-surface-warning p-4 text-sm text-warning">
              Las reservas aún no están disponibles. Completa el alta y revisa los requisitos de
              configuración antes de compartir el enlace.
            </p>
          )}
        </section>
      </div>

      <details
        open={modeOpen}
        onToggle={(event) => setModeOpen(event.currentTarget.open)}
        className="rounded-2xl border border-border bg-surface p-5"
      >
        <summary className="cursor-pointer font-semibold">Modalidad y propietario</summary>
        <div className="mt-4">
          <OperatingModelPanel tenantId={tenantId} onChanged={() => void load()} />
        </div>
      </details>
      <div className="grid items-stretch gap-5 xl:grid-cols-[0.8fr_1.2fr]">
        <section className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <UserRound className="h-5 w-5 text-accent" />
              <h2 className="text-lg font-semibold text-fg-strong">Administradores</h2>
            </div>
            <Link
              href={`/users?tenant_id=${tenant.id}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent"
            >
              Gestionar <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {data.administrators.length ? (
              data.administrators.map((admin) => (
                <article
                  key={admin.id}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-border-soft bg-surface-soft/40 p-4"
                >
                  <div>
                    <p className="font-semibold text-fg-strong">{admin.name}</p>
                    <p className="text-xs text-muted">{admin.email}</p>
                    <p className="mt-1 text-xs text-muted">
                      Último acceso: {formatDate(admin.last_login_at)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs ${admin.is_active && Boolean(admin.onboarding_completed_at) && !(tenant.setup_required && !tenant.setup_completed_at) ? 'bg-surface-success text-success' : 'bg-surface-muted text-muted'}`}
                  >
                    {!admin.is_active
                      ? 'Deshabilitado'
                      : !admin.onboarding_completed_at
                        ? 'Activación pendiente'
                        : tenant.setup_required && !tenant.setup_completed_at
                          ? 'Negocio en configuración'
                          : 'Acceso habilitado'}
                  </span>
                </article>
              ))
            ) : (
              <EmptyState
                compact
                icon={UserPlus}
                title="Sin administradores asignados"
                description="Asigna un administrador para que el negocio pueda configurar su operación."
                action={
                  <Link
                    href={`/users?tenant_id=${tenant.id}`}
                    className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-text"
                  >
                    Asignar administrador
                  </Link>
                }
              />
            )}
          </div>
        </section>
        <section className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row">
          <div className="flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-accent" />
            <h2 className="text-lg font-semibold text-fg-strong">Capacidad operacional</h2>
          </div>
          <dl className="mt-4 grid gap-px overflow-hidden rounded-2xl border border-border-soft bg-border-soft sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['Administradores', `${summary.active_administrators}/${summary.administrators}`],
              ['Empleados', `${summary.active_employees}/${summary.employees}`],
              ['Servicios', `${summary.active_services}/${summary.services}`],
              ['Clientes recurrentes', summary.repeat_customers],
              ['Citas activas', summary.active_bookings],
              ['No asistidas', summary.no_show_bookings],
            ].map(([label, value]) => (
              <div key={String(label)} className="bg-surface px-5 py-5">
                <dt className="text-xs font-medium text-muted">{label}</dt>
                <dd className="mt-2 text-2xl font-semibold tracking-tight text-fg-strong">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-accent" />
            <div>
              <h2 className="text-lg font-semibold text-fg-strong">Citas recientes</h2>
              <p className="text-xs text-muted">Últimos movimientos de la agenda del negocio</p>
            </div>
          </div>
          <Link
            href={`/bookings?tenant_id=${tenant.id}`}
            className="inline-flex items-center gap-1 text-sm font-semibold text-accent"
          >
            Ver todas <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-surface-soft text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="p-3">Cliente</th>
                <th className="p-3">Servicio</th>
                <th className="p-3">Profesional</th>
                <th className="p-3">Fecha</th>
                <th className="p-3">Monto</th>
                <th className="p-3">Estado</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_bookings.map((booking) => (
                <tr
                  key={booking.id}
                  className="border-t border-border-soft transition hover:bg-surface-soft/60"
                >
                  <td className="p-3">
                    <b>{booking.customer_name}</b>
                    <p className="text-xs text-muted">{booking.customer_email ?? 'Sin correo'}</p>
                  </td>
                  <td className="p-3">{booking.service_names}</td>
                  <td className="p-3">{booking.employee_name}</td>
                  <td className="p-3">{formatDate(booking.start_at_utc)}</td>
                  <td className="p-3 font-semibold">
                    {booking.total_price} {booking.currency}
                  </td>
                  <td className="p-3">{statusLabel(booking.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.recent_bookings.length ? (
            <EmptyState
              className="mt-3"
              compact
              icon={CalendarX2}
              title="Aún no hay citas para conciliar"
              description="Las reservas aparecerán aquí con cliente, profesional, importe y estado."
            />
          ) : null}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ReceiptText className="h-5 w-5 text-accent" />
              <h2 className="text-lg font-semibold text-fg-strong">Actividad reciente</h2>
            </div>
            <Link
              href={`/audit-logs?tenant_id=${tenant.id}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent"
            >
              Ver bitácora <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 space-y-2">
            {data.recent_activity.map((activity) => (
              <article key={activity.id} className="rounded-2xl border border-border-soft p-4">
                <p className="text-sm font-medium text-fg-strong">
                  {activity.message || activity.action.replace(/_/g, ' ')}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {activity.actor_name ?? 'Sistema'} · {formatDate(activity.created_at)}
                </p>
              </article>
            ))}
            {!data.recent_activity.length && (
              <EmptyState
                compact
                icon={Activity}
                title="Sin actividad registrada"
                description="Los cambios administrativos y operativos aparecerán en esta bitácora."
              />
            )}
          </div>
        </section>
        <section className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <WalletCards className="h-5 w-5 text-accent" />
              <h2 className="text-lg font-semibold text-fg-strong">Relación comercial con Bukky</h2>
            </div>
            <Link
              href={`/billing?tenant_id=${tenant.id}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent"
            >
              Gestionar plan <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {data.billing_summary ? (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between rounded-2xl bg-surface-soft p-4">
                <span className="text-sm text-muted">Estado de suscripción</span>
                <span className="rounded-full bg-surface-warning px-3 py-1 text-xs font-semibold text-warning">
                  {(
                    data.billing_summary.subscription?.status ?? data.billing_summary.status
                  ).replace(/_/g, ' ')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-surface-soft p-4">
                  <p className="text-xs text-muted">Plan</p>
                  <p className="mt-1 font-semibold">
                    {data.billing_summary.plan?.name ?? 'Sin plan asignado'}
                  </p>
                </div>
                <div className="rounded-2xl bg-surface-soft p-4">
                  <p className="text-xs text-muted">Saldo pendiente</p>
                  <p className="mt-1 font-semibold">
                    {(data.billing_summary.outstanding_balance_minor / 100).toFixed(2)}{' '}
                    {data.billing_summary.currency}
                  </p>
                </div>
              </div>
              <Link
                href={`/billing?tenant_id=${tenant.id}`}
                className="flex items-center justify-between rounded-2xl border border-dashed border-accent/40 bg-accent-soft/30 p-4 text-sm font-medium text-fg-strong"
              >
                <span>Ver suscripción, facturas y pagos del negocio</span>
                <ArrowUpRight className="h-4 w-4 text-accent" />
              </Link>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">Cuenta comercial pendiente de inicialización.</p>
          )}
        </section>
      </div>
      <div className="mt-6">
        <LocationsManagement tenantId={tenantId} />
      </div>
    </section>
  );
}
