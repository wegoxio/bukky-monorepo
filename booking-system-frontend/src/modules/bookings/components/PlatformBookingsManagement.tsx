'use client';

import { CalendarClock as PageIcon } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { bookingsService } from '@/modules/bookings/services/bookings.service';
import { tenantsService } from '@/modules/tenants/services/tenants.service';
import SectionHeader from '@/modules/ui/SectionHeader';
import TableSkeleton from '@/modules/ui/TableSkeleton';
import EmptyState from '@/modules/ui/EmptyState';
import type { Booking, BookingStatus } from '@/types/booking.types';
import type { Tenant } from '@/types/tenant.types';
import { CalendarX2, Search } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';

const statusLabels: Record<BookingStatus, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  IN_PROGRESS: 'En progreso',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No asistió',
};

export default function PlatformBookingsManagement() {
  const { token } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantId, setTenantId] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('tenant_id') ?? '';
  });
  const [status, setStatus] = useState<'' | BookingStatus>('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [total, setTotal] = useState(0);
  const [today, setToday] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const response = await bookingsService.findAll(
        { tenant_id: tenantId || undefined, status: status || undefined, q: search, limit: 100 },
        token,
      );
      setBookings(response.data);
      setTotal(response.pagination.total);
      setToday(response.summary.today_count);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron conciliar las citas.');
    } finally {
      setLoading(false);
    }
  }, [search, status, tenantId, token]);

  useEffect(() => {
    if (!token) return;
    void tenantsService
      .findAll(token)
      .then(setTenants)
      .catch(() => setTenants([]));
  }, [token]);
  useEffect(() => void load(), [load]);

  return (
    <section className="space-y-6">
      <SectionHeader
        icon={PageIcon}
        headerTitle="Conciliación de citas"
        headerDescription="Vista global y de solo lectura de las reservas generadas por todos los negocios."
        stats={[
          { label: 'Resultados', value: total },
          { label: 'Citas hoy', value: today },
        ]}
      />
      <div className="rounded-3xl border border-border-soft bg-surface p-5 shadow-theme-row">
        <form
          className="grid gap-3 lg:grid-cols-[1fr_240px_210px_auto]"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            setSearch(query.trim());
          }}
        >
          <div className="relative">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cliente, correo, teléfono, profesional o servicio"
              className="h-12 w-full rounded-2xl border border-border bg-surface pl-11 pr-4 text-sm outline-none focus:border-accent"
            />
          </div>
          <select
            value={tenantId}
            onChange={(event) => setTenantId(event.target.value)}
            className="h-12 rounded-2xl border border-border bg-surface px-4 text-sm"
          >
            <option value="">Todos los negocios</option>
            {tenants.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                {tenant.name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as '' | BookingStatus)}
            className="h-12 rounded-2xl border border-border bg-surface px-4 text-sm"
          >
            <option value="">Todos los estados</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button className="h-12 rounded-2xl bg-accent px-5 text-sm font-semibold text-accent-text">
            Conciliar
          </button>
        </form>
        {error ? (
          <p className="mt-4 rounded-2xl bg-surface-danger p-3 text-sm text-danger">{error}</p>
        ) : null}
        {loading ? (
          <TableSkeleton />
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="p-3">Negocio</th>
                  <th className="p-3">Cliente</th>
                  <th className="p-3">Servicio</th>
                  <th className="p-3">Profesional</th>
                  <th className="p-3">Fecha</th>
                  <th className="p-3">Monto</th>
                  <th className="p-3">Estado</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((booking) => (
                  <tr key={booking.id} className="border-t border-border-soft">
                    <td className="p-3 font-semibold text-fg-strong">
                      {booking.tenant?.name ?? booking.tenant_id}
                    </td>
                    <td className="p-3">
                      <p className="font-medium">{booking.customer_name}</p>
                      <p className="text-xs text-muted">
                        {booking.customer_email ?? booking.customer_phone ?? 'Sin contacto'}
                      </p>
                    </td>
                    <td className="p-3">
                      {booking.items.map((item) => item.service_name_snapshot).join(', ')}
                    </td>
                    <td className="p-3">{booking.employee?.name ?? 'N/A'}</td>
                    <td className="p-3">
                      {new Date(booking.start_at_utc).toLocaleString('es-ES')}
                    </td>
                    <td className="p-3 font-semibold">
                      {booking.total_price} {booking.currency}
                    </td>
                    <td className="p-3">
                      <span className="rounded-full bg-surface-soft px-3 py-1 text-xs font-medium">
                        {statusLabels[booking.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {bookings.length === 0 ? (
              <EmptyState
                className="m-4"
                compact
                icon={CalendarX2}
                title="No encontramos citas"
                description="Cambia el negocio, estado o término de búsqueda para consultar otras reservas."
              />
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
