'use client';
import { UserRound as PageIcon } from 'lucide-react';
import PageHeader from '@/modules/ui/PageHeader';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Mail, Phone, Pencil, Briefcase } from 'lucide-react';
import Avatar from '@/modules/ui/Avatar';
import { servicesService } from '@/modules/services/services/services.service';
import { useAuth } from '@/context/AuthContext';
import { useCanConfigure } from '@/context/ProductAccessContext';
import type { Employee } from '@/types/employee.types';
import type { Service } from '@/types/service.types';
export default function SoloProfessionalProfile({
  employee,
  loading,
  error,
  onEdit,
  onSchedule,
}: {
  employee?: Employee;
  loading: boolean;
  error: string;
  onEdit: (employee: Employee) => void;
  onSchedule: (employee: Employee) => void;
}) {
  const canConfigure = useCanConfigure();
  const { token } = useAuth();
  const [servicesLoading, setServicesLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [services, setServices] = useState<Service[]>([]),
    [servicesError, setServicesError] = useState('');
  useEffect(() => {
    if (!token) return;
    let active = true;
    setServicesLoading(true);
    setServicesError('');
    servicesService
      .findAll(token)
      .then((s) => {
        if (active) setServices(s);
      })
      .catch((e) => {
        if (active) setServicesError(e.message);
      })
      .finally(() => {
        if (active) setServicesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [employee?.id, token, retry]);
  if (loading)
    return (
      <div
        role="status"
        aria-label="Cargando perfil"
        className="grid gap-6 md:grid-cols-[340px_1fr]"
      >
        <div className="h-80 animate-pulse rounded-xl bg-surface" />
        <div className="h-48 animate-pulse rounded-xl bg-surface" />
      </div>
    );
  if (error || !employee)
    return (
      <p role="alert" className="p-8 text-danger">
        {error ||
          'No encontramos el perfil vinculado al propietario. Revisa la configuración del negocio.'}
      </p>
    );
  const ownServices = services.filter((s) => s.employees?.some((e) => e.id === employee.id));
  return (
    <div className="operational-view space-y-6" data-tour="employees-summary">
      <PageHeader
        title="Mi perfil profesional"
        description="Tu presentación, tus servicios y el horario en el que atiendes."
        icon={PageIcon}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
        <section
          data-tour="employees-list-panel"
          className="overflow-hidden rounded-xl border border-border bg-surface"
        >
          <div className="flex flex-col items-start gap-4 border-b border-border-soft p-5">
            <div className="flex items-center gap-5">
              <Avatar
                name={employee.name}
                imageUrl={employee.avatar_url}
                className="!h-14 !w-14 !text-lg"
              />
              <div>
                <h2 className="text-xl font-semibold">{employee.name}</h2>
                <p className="mt-2 text-sm text-muted">
                  {employee.is_active ? 'Perfil disponible para atender' : 'Perfil inactivo'}
                </p>
              </div>
            </div>
            <button
              disabled={!canConfigure}
              onClick={() => onEdit(employee)}
              className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-3 text-sm disabled:opacity-50"
            >
              <Pencil size={16} />
              Editar mi perfil
            </button>
          </div>
          <div className="grid gap-6 p-5">
            <div>
              <h3 className="mb-4 font-semibold">Contacto profesional</h3>
              <div className="space-y-3 text-sm">
                <p className="flex items-start gap-3 break-all">
                  <Mail className="shrink-0 text-accent" size={18} />
                  {employee.email}
                </p>
                <p className="flex gap-3">
                  <Phone className="shrink-0 text-accent" size={18} />
                  {employee.phone ||
                    employee.phone_e164 ||
                    'Añade tu teléfono desde Editar mi perfil'}
                </p>
              </div>
            </div>
            <div>
              <h3 className="mb-2 font-semibold">Mi disponibilidad</h3>
              <p className="mb-4 text-sm text-muted">
                Ajusta tus horas de atención, descansos y bloqueos para cada sucursal.
              </p>
              <button
                disabled={!canConfigure}
                data-tour="employees-controls"
                onClick={() => onSchedule(employee)}
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-medium text-accent-text disabled:opacity-50"
              >
                <CalendarClock size={18} />
                Configurar mi horario
              </button>
            </div>
          </div>
        </section>
        <section
          className="rounded-xl border border-border bg-surface p-5"
          data-tour="employees-table"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Briefcase size={20} className="text-accent" />
              Mis servicios
            </h2>
            <Link href="/services" className="text-sm text-accent underline">
              Gestionar servicios
            </Link>
          </div>
          {servicesLoading ? (
            <div
              role="status"
              aria-label="Cargando servicios"
              className="mt-4 h-20 animate-pulse rounded-lg bg-surface-soft"
            />
          ) : servicesError ? (
            <p role="alert" className="mt-4 text-danger">
              {servicesError}
              <button className="ui-button ml-3" onClick={() => setRetry((v) => v + 1)}>
                Reintentar
              </button>
            </p>
          ) : ownServices.length ? (
            <ul className="mt-4 divide-y divide-border-soft">
              {ownServices.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <span className="font-medium">{s.name}</span>
                  <span className="text-sm text-muted">
                    {s.duration_minutes} min · {s.is_active ? 'Activo' : 'Inactivo'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted">Todavía no tienes servicios asignados.</p>
          )}
        </section>
      </div>
    </div>
  );
}
