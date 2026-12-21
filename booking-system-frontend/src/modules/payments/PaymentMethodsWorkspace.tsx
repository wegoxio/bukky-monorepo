'use client';
import { WalletCards as PageIcon } from 'lucide-react';
import PageHeader from '@/modules/ui/PageHeader';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Eye, Pencil, Wallet } from 'lucide-react';
import { apiFetch } from '@/modules/http/services/api';
import { useCanConfigure } from '@/context/ProductAccessContext';
import type { PaymentMethod } from '@/types/payment.types';
import TableHeader from '@/modules/ui/TableHeader';
import DetailDialog from '@/modules/ui/DetailDialog';
import TableSkeleton from '@/modules/ui/TableSkeleton';
import PaymentMethodsManager from './PaymentMethodsManager';
import PaymentVisual from './PaymentVisual';
type Method = PaymentMethod & {
  completed_bookings: number;
  services: { id: string; name: string; is_active: boolean; available: boolean }[];
};
const action =
  'inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium hover:border-accent disabled:opacity-50';
const blank = (): PaymentMethod => ({
  id: '',
  code: '',
  name: '',
  is_active: true,
  requires_confirmation: false,
  has_options: false,
  icon_name: 'Wallet',
  image_url: null,
  fields: [],
  options: [],
  instructions: '',
  conditions: '',
  currencies: ['USD'],
});
export default function PaymentMethodsWorkspace() {
  const canConfigure = useCanConfigure();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [methods, setMethods] = useState<Method[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [search, setSearch] = useState(''),
    [detail, setDetail] = useState<Method | null>(null),
    [editing, setEditing] = useState<PaymentMethod | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMethods(await apiFetch<Method[]>('/payment-methods/overview'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos cargar los métodos.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const filtered = methods.filter((m) =>
    [m.name, ...m.currencies].join(' ').toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const buttons = (m: Method) => (
    <div className="flex flex-wrap gap-2">
      <button className={action} onClick={() => setDetail(m)}>
        <Eye size={16} />
        Ver detalles<span className="sr-only"> de {m.name}</span>
      </button>
      <button disabled={!canConfigure} className={action} onClick={() => setEditing(m)}>
        <Pencil size={16} />
        Editar<span className="sr-only"> {m.name}</span>
      </button>
    </div>
  );
  return (
    <section data-tour="payment-methods-workspace" className="operational-view space-y-6">
      <PageHeader
        title="Métodos de pago"
        description="Tus formas de cobro, los servicios que las admiten y su uso en citas completadas."
        icon={PageIcon}
      />
      <div className="rounded-xl border border-border bg-surface p-5">
        <TableHeader
          title="Formas de pago"
          subtitle="Consulta los detalles o configura cómo pueden pagarte tus clientes."
          inputStateValue={search}
          inputOnchange={setSearch}
          buttonOnOpen={() => setEditing(blank())}
          buttonLabel="Crear método"
          searchPlaceholder="Buscar método o moneda"
        />
        {error ? (
          <div role="alert" className="mt-5 text-danger">
            {error}
            <button onClick={() => void load()} className={action + ' ml-3'}>
              Reintentar
            </button>
          </div>
        ) : loading ? (
          <TableSkeleton />
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-muted">
            <Wallet className="mx-auto mb-3" />
            <p>No hay métodos que coincidan con tu búsqueda.</p>
          </div>
        ) : (
          <>
            <div className="mt-6 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    {[
                      'Método',
                      'Estado',
                      'Monedas',
                      'Servicios',
                      'Citas completadas',
                      'Acciones',
                    ].map((t) => (
                      <th key={t} className="px-4 py-3 font-medium">
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-soft">
                  {filtered.map((m) => (
                    <tr key={m.id} className="bg-surface">
                      <td className="px-4 py-5">
                        <div className="flex items-center gap-3">
                          <PaymentVisual {...m} />
                          <div>
                            <p className="font-semibold">{m.name}</p>
                            <p className="mt-1 text-xs text-muted">
                              {m.has_options
                                ? `${m.options.filter((o) => o.is_active).length} opciones habilitadas`
                                : 'Sin opciones adicionales'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-5">
                        <span
                          className={
                            m.is_active
                              ? 'rounded-full bg-surface-success px-3 py-1 text-success'
                              : 'rounded-full bg-surface-soft px-3 py-1 text-muted'
                          }
                        >
                          {m.is_active ? 'Habilitado' : 'Deshabilitado'}
                        </span>
                      </td>
                      <td className="px-4 py-5">{m.currencies.join(' · ')}</td>
                      <td className="px-4 py-5">{m.services.length}</td>
                      <td className="px-4 py-5 tabular-nums">{m.completed_bookings}</td>
                      <td className="px-4 py-5">{buttons(m)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-5 divide-y divide-border-soft md:hidden">
              {filtered.map((m) => (
                <article key={m.id} className="space-y-4 py-5">
                  <div className="flex items-center gap-3">
                    <PaymentVisual {...m} />
                    <div>
                      <h2 className="font-semibold">{m.name}</h2>
                      <p className="text-sm text-muted">
                        {m.is_active ? 'Habilitado' : 'Deshabilitado'} · {m.currencies.join(', ')}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm">
                    {m.services.length} servicios · {m.completed_bookings} citas completadas
                  </p>
                  {buttons(m)}
                </article>
              ))}
            </div>
          </>
        )}
      </div>
      {detail && (
        <DetailDialog title={detail.name} onClose={() => setDetail(null)}>
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-4 border-b border-border pb-5">
              <PaymentVisual {...detail} />
              <div className="mr-auto">
                <p className="font-semibold">{detail.name}</p>
                <span
                  className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs ${detail.is_active ? 'bg-surface-success text-success' : 'bg-surface-soft text-muted'}`}
                >
                  {detail.is_active ? 'Habilitado' : 'Deshabilitado'}
                </span>
                <div className="mt-2 flex gap-2">
                  {detail.currencies.map((c) => (
                    <span
                      key={c}
                      className="rounded border border-border px-2 py-1 text-xs font-medium"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-sm text-muted">Citas completadas con este método</p>
                <p className="text-3xl font-semibold tabular-nums">{detail.completed_bookings}</p>
              </div>
            </div>
            <p className="text-sm text-muted">
              Histórico de citas completadas. Este indicador no acredita que el importe haya sido
              cobrado.
            </p>
            <section className="border-b border-border pb-5">
              <h3 className="font-semibold">Servicios vinculados</h3>
              {detail.services.length ? (
                <ul className="mt-3 divide-y divide-border-soft">
                  {detail.services.map((s) => (
                    <li key={s.id} className="flex justify-between gap-3 py-3">
                      <span>{s.name}</span>
                      <span className="text-sm text-muted">
                        {s.available
                          ? 'Disponible'
                          : s.is_active
                            ? 'Sin combinación de pago disponible'
                            : 'Servicio inactivo'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">
                  Ningún servicio admite todavía este método.
                </p>
              )}
              <Link className="mt-3 inline-block text-sm text-accent underline" href="/services">
                Gestionar servicios
              </Link>
            </section>
            <section className="space-y-3">
              <h3 className="font-semibold">Datos e instrucciones</h3>
              <p className="rounded-lg bg-surface-soft p-3 text-sm">
                {detail.requires_confirmation
                  ? 'Requiere confirmar la cita'
                  : 'Sin confirmación adicional por este método'}
              </p>
              <dl className="space-y-2">
                {detail.fields.map((f, i) => (
                  <div key={i} className="grid gap-1 sm:grid-cols-2">
                    <dt className="text-sm text-muted">{f.label}</dt>
                    <dd className="break-words text-sm">{f.value || 'Sin configurar'}</dd>
                  </div>
                ))}
              </dl>
              <p className="whitespace-pre-wrap break-words text-sm">
                {detail.instructions || 'Sin instrucciones adicionales.'}
              </p>
              <h4 className="border-t border-border-soft pt-3 text-sm font-medium">Condiciones</h4>
              <p className="whitespace-pre-wrap break-words text-sm text-muted">
                {detail.conditions || 'Sin condiciones adicionales.'}
              </p>
            </section>
            {detail.has_options && (
              <section>
                <h3 className="mb-3 font-semibold">Opciones</h3>
                {detail.options.map((o, i) => (
                  <details
                    key={o.id ?? i}
                    name="method-detail-option"
                    className="border-t border-border-soft py-3"
                  >
                    <summary className="cursor-pointer font-medium">
                      {o.name} · {o.is_active ? 'Habilitada' : 'Deshabilitada'}
                    </summary>
                    <div className="mt-3 space-y-2 text-sm">
                      {o.fields.map((f, j) => (
                        <p key={j} className="break-words">
                          <span className="text-muted">{f.label}: </span>
                          {f.value}
                        </p>
                      ))}
                      <p className="whitespace-pre-wrap break-words">{o.instructions}</p>
                      <p className="whitespace-pre-wrap break-words text-muted">{o.conditions}</p>
                    </div>
                  </details>
                ))}
              </section>
            )}
            <button
              disabled={!canConfigure}
              className={action}
              onClick={() => {
                setEditing(detail);
                setDetail(null);
              }}
            >
              <Pencil size={16} />
              Editar método
            </button>
          </div>
        </DetailDialog>
      )}
      {editing && (
        <DetailDialog
          dirty={dirty}
          busy={saving}
          title={editing.id ? 'Editar método de pago' : 'Crear método de pago'}
          onClose={() => {
            setEditing(null);
            setDiscard(false);
          }}
        >
          {discard && (
            <div role="alert" className="space-y-4">
              <h3 className="text-lg font-semibold">¿Descartar los cambios?</h3>
              <div className="flex gap-3">
                <button className="ui-primary" onClick={() => setDiscard(false)}>
                  Seguir editando
                </button>
                <button
                  className="ui-button"
                  onClick={() => {
                    setDiscard(false);
                    setEditing(null);
                  }}
                >
                  Descartar cambios
                </button>
              </div>
            </div>
          )}
          <div hidden={discard}>
            <PaymentMethodsManager
              onDirtyChange={setDirty}
              onBusyChange={setSaving}
              initialMethod={editing}
              onCancel={() => (dirty ? setDiscard(true) : setEditing(null))}
              onSaved={() => {
                setEditing(null);
                void load();
              }}
            />
          </div>
        </DetailDialog>
      )}
    </section>
  );
}
