'use client';

import { useAuth } from '@/context/AuthContext';
import { customersService } from '@/modules/customers/services/customers.service';
import { useLocation } from '@/context/LocationContext';
import Avatar from '@/modules/ui/Avatar';
import DetailDialog from '@/modules/ui/DetailDialog';
import SelectField from '@/modules/ui/SelectField';
import TableSkeleton from '@/modules/ui/TableSkeleton';
import EmptyState from '@/modules/ui/EmptyState';
import type { Customer, CustomerDetail, ListCustomersResponse } from '@/types/customer.types';
import { Repeat2, Search, UserRound, Users, WalletCards } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString('es-ES', { dateStyle: 'medium' }) : 'Sin citas';
}

function formatAmounts(amounts: Array<{ currency: string; amount: string }>) {
  return amounts.length
    ? amounts
        .map(
          (item) =>
            `${Number(item.amount).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${item.currency}`,
        )
        .join(' · ')
    : 'Sin importe completado';
}

export default function CustomersManagement() {
  const { selectedLocationId } = useLocation();
  const { token } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [summary, setSummary] = useState<ListCustomersResponse['summary']>({
    total_customers: 0,
    repeat_customers: 0,
    value_by_currency: [],
  });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('frequent');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [selected, setSelected] = useState<CustomerDetail | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const response = await customersService.findAll(
        { q: search, sort, page, limit: 25, location_id: selectedLocationId || undefined },
        token,
      );
      setCustomers(response.data);
      setSummary(response.summary);
      setTotalPages(response.pagination.total_pages);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar la base de clientes.');
    } finally {
      setLoading(false);
    }
  }, [search, selectedLocationId, sort, token, page]);

  useEffect(() => {
    setPage(1);
    setSelected(null);
  }, [search, selectedLocationId, sort]);

  useEffect(() => void load(), [load]);

  const openCustomer = async (customer: Customer, detailPage = 1) => {
    if (!token || detailLoading) return;
    setDetailLoading(true);
    try {
      setSelected(
        await customersService.findOne(
          customer.id,
          token,
          selectedLocationId || undefined,
          detailPage,
        ),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo abrir el cliente.');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <section data-tour="customers-workspace" className="operational-view space-y-6">
      <header>
        <h1 className="text-3xl font-semibold text-fg-strong">Clientes</h1>
        <p className="mt-2 text-sm text-muted">
          Personas que han reservado contigo y su historial de visitas.
        </p>
      </header>
      <dl className="grid divide-y divide-border rounded-xl border border-border bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Clientes identificados', value: summary.total_customers },
          { label: 'Clientes recurrentes', value: summary.repeat_customers },
          { label: 'Valor de citas completadas', value: formatAmounts(summary.value_by_currency) },
        ].map((metric) => (
          <div key={metric.label} className="p-5">
            <dt className="text-sm text-muted">{metric.label}</dt>
            <dd className="mt-2 text-xl font-semibold tabular-nums">
              {loading ? (
                <span className="block h-7 w-20 animate-pulse rounded bg-surface-muted" />
              ) : (
                metric.value
              )}
            </dd>
          </div>
        ))}
      </dl>

      <div className="rounded-xl border border-border bg-surface p-5">
        <form
          className="flex flex-col gap-3 md:flex-row"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            setSearch(query.trim());
          }}
        >
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              aria-label="Buscar clientes"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nombre, correo o teléfono"
              className="h-12 w-full rounded-2xl border border-border bg-surface pl-11 pr-4 text-sm outline-none focus:border-accent"
            />
          </div>
          <div className="w-full shrink-0 md:w-64">
            <SelectField
              showVisual={false}
              ariaLabel="Ordenar clientes"
              value={sort}
              onValueChange={setSort}
              options={[
                { value: 'frequent', label: 'Más frecuentes' },
                { value: 'recent', label: 'Más recientes' },
                { value: 'spent', label: 'Mayor valor por moneda' },
                { value: 'name', label: 'Nombre' },
              ]}
            />
          </div>
          <button className="ui-primary">Buscar</button>
        </form>

        {error ? (
          <div role="alert" className="mt-4 rounded-lg bg-surface-danger p-3 text-sm text-danger">
            {error}
            <button className="ui-button ml-3" onClick={() => void load()}>
              Reintentar
            </button>
          </div>
        ) : null}
        {loading ? (
          <TableSkeleton />
        ) : customers.length === 0 ? (
          <EmptyState
            className="mt-5"
            icon={Users}
            title={search ? 'No encontramos clientes' : 'Tu base de clientes comenzará aquí'}
            description={
              search
                ? 'Prueba con otro nombre, correo o teléfono, o limpia la búsqueda actual.'
                : 'Los clientes aparecerán automáticamente cuando recibas citas; no necesitan registrarse.'
            }
          />
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="p-3">Cliente</th>
                  <th className="hidden p-3 text-right sm:table-cell">Citas</th>
                  <th className="hidden p-3 text-right sm:table-cell">Completadas</th>
                  <th className="hidden p-3 lg:table-cell">Última cita</th>
                  <th className="p-3 text-right">Valor completado</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr
                    key={customer.id}
                    className="cursor-pointer border-t border-border-soft hover:bg-surface-soft"
                  >
                    <td className="p-3">
                      <button
                        disabled={detailLoading}
                        className="flex items-center gap-3 text-left font-semibold text-fg-strong hover:text-accent disabled:opacity-50"
                        onClick={() => void openCustomer(customer)}
                      >
                        <Avatar name={customer.name} />
                        <span>
                          {customer.name}
                          <span className="mt-1 block text-xs font-normal text-muted">
                            Ver historial
                          </span>
                        </span>
                      </button>
                      <p className="mt-2 max-w-48 truncate text-xs text-muted">
                        {customer.email ?? customer.phone ?? 'Sin contacto'}
                      </p>
                    </td>
                    <td className="hidden p-3 text-right font-semibold tabular-nums sm:table-cell">
                      {customer.total_bookings}
                    </td>
                    <td className="hidden p-3 text-right tabular-nums sm:table-cell">
                      {customer.completed_bookings}
                    </td>
                    <td className="hidden p-3 lg:table-cell">
                      {formatDate(customer.last_booking_at)}
                    </td>
                    <td className="p-3 text-right text-xs font-medium tabular-nums sm:text-sm">
                      {formatAmounts(customer.spent_by_currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detailLoading && (
        <p role="status" className="text-sm text-muted">
          Cargando historial…
        </p>
      )}
      {totalPages > 1 && (
        <nav aria-label="Páginas de clientes" className="flex items-center justify-between">
          <button disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>
            Anterior
          </button>
          <span>
            Página {page} de {totalPages}
          </span>
          <button
            disabled={loading || page >= totalPages}
            onClick={() => setPage((value) => value + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}
      {selected ? (
        <DetailDialog title={selected.name} onClose={() => setSelected(null)}>
          <p className="text-sm text-muted">{selected.email ?? selected.phone ?? 'Sin contacto'}</p>{' '}
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-surface-soft p-4">
              <UserRound className="h-4 w-4 text-accent" />
              <p className="mt-2 text-xl font-semibold">{selected.total_bookings}</p>
              <p className="text-xs text-muted">citas totales</p>
            </div>
            <div className="rounded-2xl bg-surface-soft p-4">
              <Repeat2 className="h-4 w-4 text-accent" />
              <p className="mt-2 text-xl font-semibold">{selected.completed_bookings}</p>
              <p className="text-xs text-muted">completadas</p>
            </div>
            <div className="rounded-2xl bg-surface-soft p-4">
              <WalletCards className="h-4 w-4 text-accent" />
              <p className="mt-2 text-xl font-semibold">
                {formatAmounts(selected.spent_by_currency)}
              </p>
              <p className="text-xs text-muted">valor acumulado</p>
            </div>
          </div>
          <div className="mt-5 space-y-2">
            {selected.bookings.map((booking) => (
              <article
                key={booking.id}
                className="flex items-center justify-between rounded-2xl border border-border-soft p-4"
              >
                <div>
                  <p className="font-medium text-fg-strong">
                    {booking.items.map((item) => item.service_name_snapshot).join(', ')}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {new Date(booking.start_at_utc).toLocaleString('es-ES')}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">
                    {booking.total_price} {booking.currency}
                  </p>
                  <p className="mt-1 text-xs text-muted">{booking.status}</p>
                </div>
              </article>
            ))}
          </div>
          {selected.pagination.total_pages > 1 && (
            <nav aria-label="Páginas del historial" className="mt-4 flex justify-between">
              <button
                className="ui-button"
                disabled={detailLoading || selected.pagination.page <= 1}
                onClick={() => void openCustomer(selected, selected.pagination.page - 1)}
              >
                Anterior
              </button>
              <span>
                {selected.pagination.page} / {selected.pagination.total_pages}
              </span>
              <button
                className="ui-button"
                disabled={
                  detailLoading || selected.pagination.page >= selected.pagination.total_pages
                }
                onClick={() => void openCustomer(selected, selected.pagination.page + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
        </DetailDialog>
      ) : null}
    </section>
  );
}
