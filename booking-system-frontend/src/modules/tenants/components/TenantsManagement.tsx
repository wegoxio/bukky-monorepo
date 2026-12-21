'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Building2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { tenantsService } from '@/modules/tenants/services/tenants.service';
import { tenantAdminsService } from '@/modules/tenant-admins/services/tenant-admins.service';
import TenantEditModalContent from '@/modules/tenants/components/TenantEditModalContent';
import TenantsTable from '@/modules/tenants/components/TenantsTable';
import ConfirmActionModal from '@/modules/ui/ConfirmActionModal';
import TableEditModal from '@/modules/ui/TableEditModal';
import {
  emptyForm,
  type CreateTenantPayload,
  type Tenant,
  type TenantFormState,
  type UpdateTenantPayload,
} from '@/types/tenant.types';
import { normalizeSlug } from '@/utils/format';
import { wait } from '@/utils/delay';
import TableSkeleton from '@/modules/ui/TableSkeleton';
import TableHeader from '@/modules/ui/TableHeader';
import EmptyState from '@/modules/ui/EmptyState';
import { validateTenantCreateForm } from '@/utils/validation';
import { toast } from 'react-hot-toast';
import { useRouter } from 'next/navigation';
import { billingService } from '@/modules/billing/services/billing.service';
import type { BillingPlan } from '@/types/billing.types';

export default function TenantsManagement() {
  const { token } = useAuth();
  const router = useRouter();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<TenantFormState>(emptyForm);
  const [inviteAdminEnabled, setInviteAdminEnabled] = useState(false);
  const [inviteAdminName, setInviteAdminName] = useState('');
  const [inviteAdminEmail, setInviteAdminEmail] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tenantToDeactivate, setTenantToDeactivate] = useState<Tenant | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [plans, setPlans] = useState<BillingPlan[]>([]);

  const activeTenantsCount = useMemo(
    () => tenants.filter((tenant) => tenant.is_active).length,
    [tenants],
  );
  const aggregateBookings = useMemo(
    () => tenants.reduce((total, tenant) => total + (tenant.operational_summary?.bookings ?? 0), 0),
    [tenants],
  );
  const aggregateCustomers = useMemo(
    () =>
      tenants.reduce((total, tenant) => total + (tenant.operational_summary?.customers ?? 0), 0),
    [tenants],
  );

  const filteredTenants = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (!normalizedQuery) {
      return tenants;
    }

    return tenants.filter((tenant) => {
      const haystack = `${tenant.name} ${tenant.slug}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [tenants, searchQuery]);

  const loadTenants = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage('');
    try {
      const [data, availablePlans] = await Promise.all([
        tenantsService.findAll(token),
        billingService.listPlans(token),
      ]);
      await wait(600);
      setTenants(data);
      setPlans(availablePlans.filter((plan) => plan.is_active));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudieron cargar los negocios.';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError('');
    setInviteAdminEnabled(false);
    setInviteAdminName('');
    setInviteAdminEmail('');
  }, []);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
    resetForm();
  }, [resetForm]);

  const openCreateModal = () => {
    resetForm();
    const trial = plans.find((plan) => plan.code === 'TRIAL_90');
    setForm({ ...emptyForm, initial_plan_id: trial?.id ?? null });
    setIsModalOpen(true);
  };

  const openEditModal = (tenant: Tenant) => {
    setEditingId(tenant.id);
    setForm({
      operating_model: tenant.operating_model,
      name: tenant.name,
      slug: tenant.slug,
      is_active: tenant.is_active,
      initial_plan_id: null,
      initial_plan_interval: 'MONTH',
      initial_plan_reason: '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const openDeactivateModal = (tenant: Tenant) => {
    if (!tenant.is_active) return;
    setTenantToDeactivate(tenant);
  };

  const handleNameChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      name: value,
      slug: normalizeSlug(value),
    }));
  };

  const handleIsActiveChange = (value: boolean) => {
    setForm((prev) => ({ ...prev, is_active: value }));
  };

  const closeDeactivateModal = () => {
    if (isDeactivating) return;
    setTenantToDeactivate(null);
  };

  const handleConfirmDeactivate = async () => {
    if (!token || !tenantToDeactivate) return;
    setIsDeactivating(true);
    setErrorMessage('');
    try {
      await tenantsService.update(tenantToDeactivate.id, { is_active: false }, token);
      await loadTenants();
      toast.success('Negocio desactivado correctamente.');
      setTenantToDeactivate(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo desactivar el negocio.';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsDeactivating(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;

    const validationError = validateTenantCreateForm(form);
    if (validationError) {
      setFormError(validationError);
      toast.error(validationError);
      return;
    }

    const selectedInitialPlan = plans.find((plan) => plan.id === form.initial_plan_id);
    if (!editingId && selectedInitialPlan?.code !== 'TRIAL_90') {
      if (selectedInitialPlan && form.initial_plan_reason.trim().length < 3) {
        const planError = 'Indica el motivo de la asignación administrativa del plan.';
        setFormError(planError);
        toast.error(planError);
        return;
      }
      if (
        selectedInitialPlan &&
        !selectedInitialPlan.prices.some((price) => price.interval === form.initial_plan_interval)
      ) {
        const planError = 'El plan no tiene un precio disponible para esa periodicidad.';
        setFormError(planError);
        toast.error(planError);
        return;
      }
    }

    if (!editingId && (inviteAdminEnabled || form.operating_model === 'SOLO_PROVIDER')) {
      const normalizedInviteName = inviteAdminName.trim();
      const normalizedInviteEmail = inviteAdminEmail.trim();

      if (normalizedInviteName.length < 1 || normalizedInviteName.length > 120) {
        const inviteValidationError =
          'El nombre del administrador debe tener entre 1 y 120 caracteres.';
        setFormError(inviteValidationError);
        toast.error(inviteValidationError);
        return;
      }

      if (!/^\S+@\S+\.\S+$/.test(normalizedInviteEmail)) {
        const inviteValidationError = 'Debes ingresar un correo válido para la invitación.';
        setFormError(inviteValidationError);
        toast.error(inviteValidationError);
        return;
      }
    }

    const normalizedSlug = normalizeSlug(form.slug);
    if (!editingId && form.operating_model === 'SOLO_PROVIDER' && !form.initial_plan_id) {
      setFormError('Selecciona un plan o trial para crear el propietario y su perfil profesional.');
      return;
    }
    const createPayload: CreateTenantPayload = {
      operating_model: form.operating_model,
      ...(form.operating_model === 'SOLO_PROVIDER'
        ? { owner_name: inviteAdminName.trim(), owner_email: inviteAdminEmail.trim() }
        : {}),
      name: form.name.trim(),
      slug: normalizedSlug,
      initial_plan_id: form.initial_plan_id,
      ...(form.initial_plan_id
        ? {
            initial_plan_interval: form.initial_plan_interval,
            initial_plan_reason: form.initial_plan_reason.trim(),
          }
        : {}),
    };

    setIsSaving(true);
    setFormError('');

    try {
      if (editingId) {
        const updatePayload: UpdateTenantPayload = {
          name: createPayload.name,
          slug: createPayload.slug,
          is_active: form.is_active,
        };
        await tenantsService.update(editingId, updatePayload, token);
        toast.success('Negocio actualizado correctamente.');
      } else {
        const createdTenant = await tenantsService.create(createPayload, token);
        toast.success('Negocio creado correctamente.');

        if (createdTenant.invitation_status === 'FAILED')
          toast.error(
            'El negocio y su propietario se crearon. Reenvía la invitación desde Administradores.',
          );
        if (createdTenant.invitation_status === 'SENT')
          toast.success('Invitación del propietario enviada.');
        if (inviteAdminEnabled && form.operating_model !== 'SOLO_PROVIDER') {
          try {
            await tenantAdminsService.create(
              {
                name: inviteAdminName.trim(),
                email: inviteAdminEmail.trim(),
                tenant_id: createdTenant.id,
              },
              token,
            );
            toast.success('Invitación del administrador enviada.');
          } catch (inviteError) {
            const inviteErrorMessage =
              inviteError instanceof Error
                ? inviteError.message
                : 'No se pudo enviar la invitación del administrador.';
            toast.error(`Negocio creado, pero la invitación falló: ${inviteErrorMessage}`);
          }
        }
      }

      await loadTenants();
      closeModal();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo guardar el negocio.';
      setFormError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const viewStats = [
    {
      label: 'Negocios totales',
      value: tenants.length,
    },
    {
      label: 'Negocios habilitados',
      value: activeTenantsCount,
    },
    {
      label: 'Altas pendientes',
      value: tenants.filter((t) => t.is_active && t.setup_required && !t.setup_completed_at).length,
    },
    { label: 'Citas registradas', value: aggregateBookings },
    { label: 'Clientes identificados', value: aggregateCustomers },
  ];

  return (
    <section data-tour="tenants-page" className="space-y-6 p-2 sm:p-4">
      <header data-tour="tenants-summary">
        <div className="mb-6 flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <Building2 aria-hidden="true" className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-fg-strong">Negocios</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Tus negocios, su configuración y su actividad en un solo lugar.
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3 xl:grid-cols-5">
          {viewStats.map((stat) => (
            <div
              key={stat.label}
              className="bg-surface px-5 py-4 last:col-span-2 xl:last:col-span-1"
            >
              <dt className="text-xs font-medium text-muted">{stat.label}</dt>
              <dd className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-fg-strong">
                {isLoading ? '—' : stat.value}
              </dd>
            </div>
          ))}
        </dl>
      </header>

      {isLoading ? (
        <TableSkeleton />
      ) : (
        <div
          data-tour="tenants-list-panel"
          className="rounded-2xl border border-border bg-surface p-4 sm:p-6"
        >
          <div data-tour="tenants-controls">
            <TableHeader
              title="Todos los negocios"
              subtitle="Abre un negocio para revisar su alta, equipo y reservas."
              inputStateValue={searchQuery}
              inputOnchange={setSearchQuery}
              buttonOnOpen={openCreateModal}
              buttonLabel="Crear negocio"
            />
          </div>

          {errorMessage ? (
            <p className="mt-4 text-sm text-danger">{errorMessage}</p>
          ) : filteredTenants.length === 0 ? (
            <EmptyState
              className="mt-6"
              icon={Building2}
              title={tenants.length === 0 ? 'Crea el primer negocio' : 'No encontramos negocios'}
              description={
                tenants.length === 0
                  ? 'Registra un negocio para asignarle administradores, plan y configuración operativa.'
                  : 'Prueba otro nombre o limpia la búsqueda actual.'
              }
            />
          ) : (
            <div data-tour="tenants-table">
              <TenantsTable
                tenants={filteredTenants}
                onOpen={(tenant) => router.push(`/tenants/${tenant.id}`)}
                onEdit={openEditModal}
                onDeactivate={openDeactivateModal}
              />
            </div>
          )}
        </div>
      )}

      <TableEditModal
        isOpen={isModalOpen}
        badgeLabel={editingId ? 'Editar negocio' : 'Nuevo negocio'}
        badgeIcon={<Building2 className="h-3.5 w-3.5" />}
        title={editingId ? 'Editar negocio' : 'Crear negocio'}
        description="Define el nombre comercial y el slug técnico del negocio."
        helperText="Esta acción impacta el acceso y el contexto de usuarios del negocio."
        errorMessage={formError}
        submitText={
          isSaving
            ? 'Guardando...'
            : editingId
              ? 'Guardar cambios'
              : inviteAdminEnabled
                ? 'Crear negocio e invitar'
                : 'Crear negocio'
        }
        isSubmitting={isSaving}
        onClose={closeModal}
        onSubmit={handleSubmit}
      >
        <TenantEditModalContent
          form={form}
          onOperatingModelChange={(operating_model) =>
            setForm((prev) => ({ ...prev, operating_model }))
          }
          plans={plans}
          isEditing={!!editingId}
          inviteAdminEnabled={inviteAdminEnabled}
          inviteAdminName={inviteAdminName}
          inviteAdminEmail={inviteAdminEmail}
          onNameChange={handleNameChange}
          onIsActiveChange={handleIsActiveChange}
          onInitialPlanChange={(value) =>
            setForm((current) => ({ ...current, initial_plan_id: value }))
          }
          onInitialPlanIntervalChange={(value) =>
            setForm((current) => ({ ...current, initial_plan_interval: value }))
          }
          onInitialPlanReasonChange={(value) =>
            setForm((current) => ({ ...current, initial_plan_reason: value }))
          }
          onInviteAdminEnabledChange={setInviteAdminEnabled}
          onInviteAdminNameChange={setInviteAdminName}
          onInviteAdminEmailChange={setInviteAdminEmail}
        />
      </TableEditModal>

      <ConfirmActionModal
        isOpen={!!tenantToDeactivate}
        title="Desactivar negocio"
        description="El negocio quedará inactivo y se bloqueará el acceso de sus administradores y su enlace público de reservas."
        checkboxLabel="Confirmo que deseo desactivar este negocio."
        confirmText="Desactivar negocio"
        isConfirming={isDeactivating}
        onClose={closeDeactivateModal}
        onConfirm={() => void handleConfirmDeactivate()}
      />
    </section>
  );
}
