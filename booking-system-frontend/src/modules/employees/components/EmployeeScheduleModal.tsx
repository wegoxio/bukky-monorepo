'use client';

import { useModalPresence } from '@/hooks/useModalPresence';
import type { Employee } from '@/types/employee.types';
import { Building2, CalendarClock, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from '@/context/LocationContext';
import { locationsService } from '@/modules/locations/services/locations.service';
import { toast } from 'react-hot-toast';
import SelectField, { type SelectOption } from '@/modules/ui/SelectField';

const BookingsSchedulePanel = dynamic(
  () => import('@/modules/bookings/components/BookingsSchedulePanel'),
  {
    ssr: false,
    loading: () => (
      <div className="inline-flex items-center gap-2 text-sm text-muted">
        Cargando configurador de horario...
      </div>
    ),
  },
);

type EmployeeScheduleModalProps = {
  isOpen: boolean;
  token: string | null;
  employees: Employee[];
  selectedEmployeeId: string;
  onSelectEmployee: (employeeId: string) => void;
  onClose: () => void;
};

export default function EmployeeScheduleModal({
  isOpen,
  token,
  employees,
  selectedEmployeeId,
  onSelectEmployee,
  onClose,
}: EmployeeScheduleModalProps): React.ReactNode {
  const { shouldRender, isVisible } = useModalPresence(isOpen, 0);
  const { locations, selectedLocationId } = useLocation();
  const [scheduleLocationId, setScheduleLocationId] = useState('');
  const [assignedLocationIds, setAssignedLocationIds] = useState<string[]>([]);
  const [isLoadingLocations, setIsLoadingLocations] = useState(false);

  const activeLocations = useMemo(
    () => locations.filter((location) => location.is_active),
    [locations],
  );

  const loadAssignedLocations = useCallback(async () => {
    if (!isOpen || !token || !selectedEmployeeId) return;
    setIsLoadingLocations(true);
    try {
      const assignments = await Promise.all(
        activeLocations.map(async (location) => ({
          location,
          assignments: await locationsService.assignments(location.id, token),
        })),
      );
      const assigned = assignments
        .filter(({ assignments: item }) => item.employee_ids.includes(selectedEmployeeId))
        .map(({ location }) => location.id);
      setAssignedLocationIds(assigned);
      setScheduleLocationId((current) => {
        if (assigned.includes(current)) return current;
        if (selectedLocationId && assigned.includes(selectedLocationId)) return selectedLocationId;
        const primary = activeLocations.find(
          (location) => location.is_primary && assigned.includes(location.id),
        );
        return primary?.id ?? assigned[0] ?? '';
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'No se pudieron cargar las sucursales del profesional.';
      toast.error(message);
      setAssignedLocationIds([]);
      setScheduleLocationId('');
    } finally {
      setIsLoadingLocations(false);
    }
  }, [activeLocations, isOpen, selectedEmployeeId, selectedLocationId, token]);

  useEffect(() => {
    void loadAssignedLocations();
  }, [loadAssignedLocations]);

  useEffect(() => {
    if (!shouldRender) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [shouldRender]);

  if (!shouldRender) return null;

  const selectedEmployee = employees.find((employee) => employee.id === selectedEmployeeId);
  const assignedLocations = activeLocations.filter((location) =>
    assignedLocationIds.includes(location.id),
  );
  const locationOptions: SelectOption[] = assignedLocations.map((location) => ({
    value: location.id,
    label: location.name,
    description: location.is_primary ? 'Sucursal principal' : 'Sucursal adicional',
    icon: Building2,
  }));

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        isVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <button
        type="button"
        aria-label="Cerrar modal"
        className={`absolute inset-0 bg-overlay ${isVisible ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />

      <div
        className={`relative z-10 flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-[32px] border border-inverse-60 bg-gradient-to-b from-surface-warm to-surface-soft shadow-theme-modal-lg ${
          isVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border-soft px-6 py-5">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-border-warning bg-surface-warning px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-warning">
              <CalendarClock className="h-3.5 w-3.5" />
              Horario
            </div>
            <h3 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-fg-strong">
              Configurar agenda profesional
            </h3>
            <p className="mt-1 text-sm text-muted">
              {selectedEmployee
                ? `Editando horario de ${selectedEmployee.name}.`
                : 'Selecciona y configura horas de trabajo, descansos y bloqueos.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border-soft bg-surface text-neutral transition-colors hover:bg-secondary-hover"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mb-5 rounded-2xl border border-border-soft bg-surface px-4 py-4">
            <div className="grid gap-4 md:grid-cols-2 md:items-end">
              <div>
                <p className="text-sm font-semibold text-fg-strong">Sucursal de la agenda</p>
                <p className="mt-1 text-sm text-muted">
                  Cada sucursal conserva su propio horario para este profesional.
                </p>
              </div>
              <div className="grid gap-2 text-sm font-medium text-neutral">
                <span>Sucursal</span>
                <SelectField
                  value={scheduleLocationId}
                  options={locationOptions}
                  placeholder={
                    isLoadingLocations
                      ? 'Cargando sucursales...'
                      : assignedLocations.length === 0
                        ? 'Sin sucursales asignadas'
                        : 'Selecciona una sucursal'
                  }
                  disabled={isLoadingLocations || assignedLocations.length === 0}
                  onValueChange={setScheduleLocationId}
                  triggerClassName="h-12 rounded-2xl px-4"
                  contentClassName="z-[80]"
                />
              </div>
            </div>
          </div>

          {!isLoadingLocations && assignedLocations.length === 0 ? (
            <div className="rounded-2xl border border-border-warning bg-surface-warning p-5 text-sm text-warning">
              Este profesional no está asignado a ninguna sucursal activa. Asígnalo desde la gestión
              de sucursales antes de configurar su agenda.
            </div>
          ) : scheduleLocationId ? (
            <BookingsSchedulePanel
              key={`${selectedEmployeeId}:${scheduleLocationId}`}
              token={token}
              employees={employees}
              selectedEmployeeId={selectedEmployeeId}
              onSelectEmployee={onSelectEmployee}
              locationId={scheduleLocationId}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
