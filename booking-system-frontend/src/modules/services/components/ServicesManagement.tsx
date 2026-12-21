'use client';

import { BriefcaseBusiness as PageIcon } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { employeesService } from '@/modules/employees/services/employees.service';
import { servicesService } from '@/modules/services/services/services.service';
import ServiceEditModalContent from '@/modules/services/components/ServiceEditModalContent';
import { ServicesList } from '@/modules/services/components/ServicesList';
import { getPhoneSearchValue } from '@/modules/phone/utils/phone';
import SectionHeader from '@/modules/ui/SectionHeader';
import TableEditModal from '@/modules/ui/TableEditModal';
import TableHeader from '@/modules/ui/TableHeader';
import TableSkeleton from '@/modules/ui/TableSkeleton';
import EmptyState from '@/modules/ui/EmptyState';
import type { Employee } from '@/types/employee.types';
import type { Service, ServiceFormState } from '@/types/service.types';
import { wait } from '@/utils/delay';
import { validateServiceForm } from '@/utils/validation';
import {
  emptyServiceForm,
  serviceToFormState,
  toCreateServicePayload,
  toUpdateServicePayload,
} from '../utils/service-form.utils';
import { toast } from 'react-hot-toast';
import { useLocation } from '@/context/LocationContext';
import { locationsService } from '@/modules/locations/services/locations.service';

export default function ServicesManagement() {
  const { token } = useAuth();
  const { selectedLocationId, locations } = useLocation();
  const [services, setServices] = useState<Service[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTogglingId, setIsTogglingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<ServiceFormState>(emptyServiceForm);
  const [searchQuery, setSearchQuery] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [assignedServiceIds, setAssignedServiceIds] = useState<string[]>([]);
  const [serviceImageFile, setServiceImageFile] = useState<File | null>(null);

  const activeEmployees = useMemo(
    () => employees.filter((employee) => employee.is_active),
    [employees],
  );
  const activeLocations = useMemo(
    () => locations.filter((location) => location.is_active),
    [locations],
  );

  const activeServicesCount = useMemo(
    () => services.filter((service) => service.is_active).length,
    [services],
  );

  const filteredServices = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const scoped = selectedLocationId
      ? services.filter((service) => assignedServiceIds.includes(service.id))
      : services;
    if (!normalizedQuery) return scoped;

    return scoped.filter((service) => {
      const employeeNames = service.employees.map((employee) => employee.name).join(' ');
      const haystack =
        `${service.name} ${service.description ?? ''} ${service.instructions ?? ''} ${employeeNames} ${service.currency}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [assignedServiceIds, searchQuery, selectedLocationId, services]);

  const filteredEmployees = useMemo(() => {
    const normalizedQuery = employeeSearch.trim().toLowerCase();
    if (!normalizedQuery) {
      return activeEmployees;
    }

    return activeEmployees.filter((employee) => {
      const haystack = `${employee.name} ${employee.email} ${getPhoneSearchValue({
        display: employee.phone,
        nationalNumber: employee.phone_national_number,
        e164: employee.phone_e164,
      })}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [activeEmployees, employeeSearch]);

  const selectedEmployees = useMemo(
    () => activeEmployees.filter((employee) => form.employee_ids.includes(employee.id)),
    [activeEmployees, form.employee_ids],
  );

  const loadData = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage('');
    try {
      const [servicesData, employeesData, assignments] = await Promise.all([
        servicesService.findAll(token),
        employeesService.findAll(token),
        selectedLocationId ? locationsService.assignments(selectedLocationId, token) : null,
      ]);
      await wait(600);
      setServices(servicesData);
      setEmployees(employeesData);
      setAssignedServiceIds(assignments?.service_ids ?? servicesData.map((item) => item.id));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo cargar información.';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [selectedLocationId, token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setForm({ ...emptyServiceForm, location_ids: [] });
    setFormError('');
    setEmployeeSearch('');
    setServiceImageFile(null);
  }, []);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
    resetForm();
  }, [resetForm]);

  const openCreateModal = () => {
    resetForm();
    const defaultLocation =
      activeLocations.find((location) => location.id === selectedLocationId) ??
      activeLocations.find((location) => location.is_primary) ??
      activeLocations[0];
    setForm({
      ...emptyServiceForm,
      location_ids: defaultLocation ? [defaultLocation.id] : [],
    });
    setIsModalOpen(true);
  };

  const openEditModal = (service: Service) => {
    setServiceImageFile(null);
    setEditingId(service.id);
    setForm(serviceToFormState(service));
    setFormError('');
    setEmployeeSearch('');
    setIsModalOpen(true);
  };

  const handleEmployeeToggle = (employeeId: string) => {
    setForm((prev) => {
      const selected = new Set(prev.employee_ids);
      if (selected.has(employeeId)) {
        selected.delete(employeeId);
      } else {
        selected.add(employeeId);
      }
      return { ...prev, employee_ids: Array.from(selected) };
    });
  };

  const handleLocationToggle = (locationId: string) => {
    setForm((prev) => ({
      ...prev,
      location_ids: prev.location_ids.includes(locationId)
        ? prev.location_ids.filter((id) => id !== locationId)
        : [...prev.location_ids, locationId],
    }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;

    const validationError = validateServiceForm(form);
    if (validationError) {
      setFormError(validationError);
      toast.error(validationError);
      return;
    }

    setIsSaving(true);
    setFormError('');
    try {
      let saved: Service;
      if (editingId) {
        saved = await servicesService.update(editingId, toUpdateServicePayload(form), token);
        toast.success('Servicio actualizado correctamente.');
      } else {
        const created = await servicesService.create(toCreateServicePayload(form), token);
        saved = created;
        toast.success('Servicio creado correctamente.');
      }
      if (serviceImageFile) await servicesService.uploadImage(saved.id, serviceImageFile, token);
      await loadData();
      closeModal();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo guardar el servicio.';
      setFormError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleServiceStatus = async (service: Service) => {
    if (!token) return;
    setIsTogglingId(service.id);
    setErrorMessage('');
    try {
      await servicesService.toggleStatus(service.id, { is_active: !service.is_active }, token);
      await loadData();
      toast.success(
        service.is_active
          ? 'Servicio desactivado correctamente.'
          : 'Servicio activado correctamente.',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo cambiar el estado.';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsTogglingId(null);
    }
  };

  const servicesStats = [
    { label: 'Servicios', value: services.length },
    { label: 'Activos', value: activeServicesCount },
    { label: 'Empleados activos', value: activeEmployees.length },
  ];

  return (
    <section data-tour="services-page" className="space-y-4">
      <div data-tour="services-summary">
        <SectionHeader
          icon={PageIcon}
          headerTitle="Servicios"
          headerDescription="Crea y edita servicios del negocio. Cada servicio debe tener al menos un empleado asignado."
          stats={servicesStats}
        />
      </div>

      {isLoading ? (
        <TableSkeleton />
      ) : (
        <div
          data-tour="services-list-panel"
          className="rounded-[28px] border border-card-border bg-surface-panel p-5 shadow-theme-card"
        >
          <div data-tour="services-controls">
            <TableHeader
              title="Listado"
              subtitle="Vista operativa de precios, tiempos y equipo asignado."
              inputStateValue={searchQuery}
              inputOnchange={setSearchQuery}
              buttonOnOpen={openCreateModal}
              buttonLabel="Crear servicio"
              searchPlaceholder="Buscar por nombre, descripción o equipo"
            />
          </div>

          {errorMessage ? (
            <p className="mt-4 text-sm text-danger">{errorMessage}</p>
          ) : filteredServices.length === 0 ? (
            <EmptyState
              className="mt-6"
              icon={Sparkles}
              title={services.length === 0 ? 'Crea tu primer servicio' : 'No encontramos servicios'}
              description={
                services.length === 0
                  ? 'Define precio, duración y profesionales para comenzar a recibir reservas.'
                  : 'Prueba otro término o limpia el filtro actual.'
              }
              action={
                services.length === 0 ? (
                  <button
                    onClick={openCreateModal}
                    className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-text"
                  >
                    Crear servicio
                  </button>
                ) : null
              }
            />
          ) : (
            <div data-tour="services-table">
              <ServicesList
                services={filteredServices}
                isTogglingId={isTogglingId}
                onEdit={openEditModal}
                onToggleStatus={(service) => void handleToggleServiceStatus(service)}
              />
            </div>
          )}
        </div>
      )}

      <TableEditModal
        isOpen={isModalOpen}
        badgeLabel={editingId ? 'Editar servicio' : 'Nuevo servicio'}
        badgeIcon={<Sparkles className="h-3.5 w-3.5" />}
        title={editingId ? 'Editar servicio' : 'Crear servicio'}
        description="Configura nombre, precio, duración y el equipo asignado desde un solo lugar."
        helperText="Los cambios se guardan en el mismo flujo actual."
        errorMessage={formError}
        submitText={isSaving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear servicio'}
        isSubmitting={isSaving}
        maxWidthClassName="max-w-4xl"
        onClose={closeModal}
        onSubmit={handleSubmit}
      >
        <ServiceEditModalContent
          form={form}
          isEditing={!!editingId}
          activeEmployees={activeEmployees}
          activeLocations={activeLocations}
          filteredEmployees={filteredEmployees}
          selectedEmployees={selectedEmployees}
          employeeSearch={employeeSearch}
          onFormChange={setForm}
          onEmployeeSearchChange={setEmployeeSearch}
          onEmployeeToggle={handleEmployeeToggle}
          onLocationToggle={handleLocationToggle}
          imageFile={serviceImageFile}
          onImageFileChange={setServiceImageFile}
        />
      </TableEditModal>
    </section>
  );
}
