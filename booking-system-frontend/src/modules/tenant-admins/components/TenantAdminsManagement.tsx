'use client';

import { ShieldUser as PageIcon } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Users2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import TenantAdminModalContent from '@/modules/tenant-admins/components/TenantAdminModalContent';
import { tenantAdminsService } from '@/modules/tenant-admins/services/tenant-admins.service';
import { tenantsService } from '@/modules/tenants/services/tenants.service';
import ConfirmActionModal from '@/modules/ui/ConfirmActionModal';
import TableEditModal from '@/modules/ui/TableEditModal';
import type {
  CreateTenantAdminPayload,
  TenantAdmin,
  TenantAdminFormState,
  UpdateTenantAdminPayload,
} from '@/types/tenant-admin.types';
import type { Tenant } from '@/types/tenant.types';
import TableSkeleton from '@/modules/ui/TableSkeleton';
import EmptyState from '@/modules/ui/EmptyState';
import { validateTenantAdminCreateForm } from '@/utils/validation';
import SectionHeader from '@/modules/ui/SectionHeader';
import TableHeader from '@/modules/ui/TableHeader';
import TenantsAdminsTable from './TenantAdminsTable';
import { wait } from '@/utils/delay';
import { toast } from 'react-hot-toast';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

const emptyForm: TenantAdminFormState = {
  name: '',
  email: '',
  tenant_id: '',
  is_active: true,
};

export default function TenantAdminsManagement() {
  const searchParams = useSearchParams();
  const scopedTenantId = searchParams.get('tenant_id') ?? '';
  const { token } = useAuth();
  const [tenantAdmins, setTenantAdmins] = useState<TenantAdmin[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<TenantAdminFormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tenantAdminToDeactivate, setTenantAdminToDeactivate] = useState<TenantAdmin | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [tenantAdminToResendInvitation, setTenantAdminToResendInvitation] =
    useState<TenantAdmin | null>(null);
  const [isResendingInvitation, setIsResendingInvitation] = useState(false);

  const managedTenantsCount = useMemo(
    () => new Set(tenantAdmins.map((tenantAdmin) => tenantAdmin.tenant_id)).size,
    [tenantAdmins],
  );

  const filteredTenantAdmins = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return tenantAdmins.filter((tenantAdmin) => {
      if (scopedTenantId && tenantAdmin.tenant_id !== scopedTenantId) return false;
      if (!normalizedQuery) return true;
      const haystack =
        `${tenantAdmin.name} ${tenantAdmin.email} ${tenantAdmin.tenant?.name ?? ''}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [tenantAdmins, searchQuery, scopedTenantId]);

  const loadData = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage('');
    try {
      const [tenantAdminsData, tenantsData] = await Promise.all([
        tenantAdminsService.findAll(token),
        tenantsService.findAll(token),
      ]);
      await wait(600);
      setTenantAdmins(tenantAdminsData);
      setTenants(tenantsData);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo cargar información.';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError('');
  }, []);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
    resetForm();
  }, [resetForm]);

  const openCreateModal = () => {
    resetForm();
    if (scopedTenantId || tenants.length > 0) {
      setForm((prev) => ({ ...prev, tenant_id: scopedTenantId || tenants[0].id }));
    }
    setIsModalOpen(true);
  };

  const openEditModal = (tenantAdmin: TenantAdmin) => {
    setEditingId(tenantAdmin.id);
    setForm({
      name: tenantAdmin.name,
      email: tenantAdmin.email,
      tenant_id: tenantAdmin.tenant_id,
      is_active: tenantAdmin.is_active,
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const openDeactivateModal = (tenantAdmin: TenantAdmin) => {
    if (!tenantAdmin.is_active) return;
    setTenantAdminToDeactivate(tenantAdmin);
  };

  const openResendInvitationModal = (tenantAdmin: TenantAdmin) => {
    if (!tenantAdmin.is_active || tenantAdmin.access_state === 'ACTIVE') return;
    setTenantAdminToResendInvitation(tenantAdmin);
  };

  const handleNameChange = (value: string) => {
    setForm((prev) => ({ ...prev, name: value }));
  };

  const handleEmailChange = (value: string) => {
    setForm((prev) => ({ ...prev, email: value }));
  };

  const handleTenantChange = (value: string) => {
    setForm((prev) => ({ ...prev, tenant_id: value }));
  };

  const handleIsActiveChange = (value: boolean) => {
    setForm((prev) => ({ ...prev, is_active: value }));
  };

  const closeDeactivateModal = () => {
    if (isDeactivating) return;
    setTenantAdminToDeactivate(null);
  };

  const closeResendInvitationModal = () => {
    if (isResendingInvitation) return;
    setTenantAdminToResendInvitation(null);
  };

  const handleConfirmDeactivate = async () => {
    if (!token || !tenantAdminToDeactivate) return;
    setIsDeactivating(true);
    setErrorMessage('');
    try {
      await tenantAdminsService.update(tenantAdminToDeactivate.id, { is_active: false }, token);
      await loadData();
      toast.success('Administrador desactivado correctamente.');
      setTenantAdminToDeactivate(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudo desactivar el administrador.';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsDeactivating(false);
    }
  };

  const handleConfirmResendInvitation = async () => {
    if (!token || !tenantAdminToResendInvitation) return;
    setIsResendingInvitation(true);
    setErrorMessage('');
    try {
      await tenantAdminsService.resendInvitation(tenantAdminToResendInvitation.id, token);
      await loadData();
      toast.success('Invitación reenviada correctamente.');
      setTenantAdminToResendInvitation(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo reenviar la invitación.';
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsResendingInvitation(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;

    const validationError = validateTenantAdminCreateForm(form, !!editingId);
    if (validationError) {
      setFormError(validationError);
      toast.error(validationError);
      return;
    }

    const basePayload = {
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
    };

    setIsSaving(true);
    setFormError('');

    try {
      if (editingId) {
        const payload: UpdateTenantAdminPayload = {
          ...basePayload,
          is_active: form.is_active,
        };

        await tenantAdminsService.update(editingId, payload, token);
        toast.success('Administrador actualizado correctamente.');
      } else {
        const payload: CreateTenantAdminPayload = {
          ...basePayload,
          tenant_id: form.tenant_id,
        };
        await tenantAdminsService.create(payload, token);
        toast.success('Invitación enviada correctamente.');
      }

      await loadData();
      closeModal();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudo guardar el administrador.';
      setFormError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const contextualAdmins = scopedTenantId
    ? tenantAdmins.filter((admin) => admin.tenant_id === scopedTenantId)
    : tenantAdmins;
  const contextualActiveCount = contextualAdmins.filter((admin) => admin.is_active).length;
  const TenantsAdminStats = [
    {
      label: 'Admins',
      value: contextualAdmins.length,
    },
    {
      label: 'Cuentas habilitadas',
      value: contextualActiveCount,
    },
    {
      label: 'Activaciones pendientes',
      value: contextualAdmins.filter((admin) => admin.is_active && admin.access_state !== 'ACTIVE')
        .length,
    },
    {
      label: 'Negocios cubiertos',
      value: scopedTenantId ? 1 : managedTenantsCount,
    },
  ];
  const scopedTenant = tenants.find((tenant) => tenant.id === scopedTenantId);

  return (
    <section data-tour="tenant-admins-page" className="space-y-4">
      {scopedTenantId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/20 bg-accent-soft/30 px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.16em] text-accent">
              Gestión del negocio
            </p>
            <p className="mt-1 font-semibold">{scopedTenant?.name ?? 'Negocio seleccionado'}</p>
          </div>
          <Link
            href={`/tenants/${scopedTenantId}`}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" /> Volver al negocio
          </Link>
        </div>
      )}
      <div data-tour="tenant-admins-summary">
        <SectionHeader
          icon={PageIcon}
          headerTitle={
            scopedTenantId
              ? `Administradores de ${scopedTenant?.name ?? 'este negocio'}`
              : 'Administradores de negocio'
          }
          headerDescription={
            scopedTenantId
              ? 'Gestiona exclusivamente las cuentas con acceso a este negocio.'
              : 'Gestiona cuentas administrativas por negocio y su estado de acceso.'
          }
          stats={TenantsAdminStats}
        />
      </div>

      {isLoading ? (
        <TableSkeleton />
      ) : (
        <div
          data-tour="tenant-admins-list-panel"
          className="rounded-[28px] border border-card-border bg-surface-panel p-5 shadow-theme-card"
        >
          <div data-tour="tenant-admins-controls">
            <TableHeader
              title="Listado"
              subtitle="Usuarios con rol administrador y negocio asignado."
              inputStateValue={searchQuery}
              inputOnchange={setSearchQuery}
              buttonOnOpen={openCreateModal}
              buttonLabel="Invitar administrador"
            />
          </div>

          {errorMessage ? (
            <p className="mt-4 text-sm text-danger">{errorMessage}</p>
          ) : filteredTenantAdmins.length === 0 ? (
            <EmptyState
              className="mt-6"
              icon={Users2}
              title={
                tenantAdmins.length === 0
                  ? 'Sin administradores asignados'
                  : 'No encontramos administradores'
              }
              description={
                tenants.length === 0
                  ? 'Primero crea un negocio para poder invitar a su administrador.'
                  : tenantAdmins.length === 0
                    ? 'Invita al primer responsable para delegar la gestión del negocio.'
                    : 'Prueba otro nombre o correo, o limpia el filtro actual.'
              }
            />
          ) : (
            <div data-tour="tenant-admins-table">
              <TenantsAdminsTable
                tenantsAdmin={filteredTenantAdmins}
                onEdit={openEditModal}
                onDeactivate={openDeactivateModal}
                onResendInvitation={openResendInvitationModal}
              />
            </div>
          )}
        </div>
      )}

      <TableEditModal
        isOpen={isModalOpen}
        badgeLabel={editingId ? 'Editar administrador' : 'Nuevo administrador'}
        badgeIcon={<Users2 className="h-3.5 w-3.5" />}
        title={editingId ? 'Editar administrador' : 'Crear administrador'}
        description="Asigna el negocio y el correo desde el que el cliente activará su acceso."
        helperText="La contraseña inicial no la define Bukky: el cliente la crea desde un enlace seguro."
        errorMessage={formError}
        submitText={isSaving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Enviar invitación'}
        isSubmitting={isSaving}
        onClose={closeModal}
        onSubmit={handleSubmit}
      >
        <TenantAdminModalContent
          form={form}
          tenants={tenants}
          isEditing={!!editingId || !!scopedTenantId}
          onNameChange={handleNameChange}
          onEmailChange={handleEmailChange}
          onTenantChange={handleTenantChange}
          onIsActiveChange={handleIsActiveChange}
        />
      </TableEditModal>

      <ConfirmActionModal
        isOpen={!!tenantAdminToDeactivate}
        title="Desactivar administrador"
        description="El administrador quedará inactivo y no podrá acceder al panel del negocio."
        checkboxLabel="Confirmo que deseo desactivar este administrador."
        confirmText="Desactivar administrador"
        isConfirming={isDeactivating}
        onClose={closeDeactivateModal}
        onConfirm={() => void handleConfirmDeactivate()}
      />

      <ConfirmActionModal
        isOpen={!!tenantAdminToResendInvitation}
        title="Reenviar invitación"
        description={`Se invalidarán las invitaciones anteriores de ${tenantAdminToResendInvitation?.email ?? 'este administrador'} y se enviará un nuevo enlace. Solo el enlace nuevo quedará válido.`}
        checkboxLabel="Confirmo que deseo invalidar invitaciones anteriores y enviar una nueva."
        confirmText="Reenviar invitación"
        isConfirming={isResendingInvitation}
        onClose={closeResendInvitationModal}
        onConfirm={() => void handleConfirmResendInvitation()}
      />
    </section>
  );
}
