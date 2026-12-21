'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useCanConfigure, useProductAccess } from '@/context/ProductAccessContext';
import { apiFetch } from '@/modules/http/services/api';
import type { OperatingModel, Tenant } from '@/types/tenant.types';
import { toast } from 'react-hot-toast';

type Options = {
  tenant: Tenant;
  administrators: Array<{ id: string; name: string; email: string }>;
  employees: Array<{ id: string; name: string; is_active: boolean; owner_user_id: string | null }>;
  can_manage: boolean;
};

export default function OperatingModelPanel({
  tenantId,
  onChanged,
}: {
  tenantId: string;
  onChanged?: () => void;
}) {
  const { token, user } = useAuth();
  const { refresh } = useProductAccess();
  const canConfigure = useCanConfigure();
  const [data, setData] = useState<Options | null>(null);
  const [model, setModel] = useState<OperatingModel>('TEAM');
  const [ownerId, setOwnerId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const result = await apiFetch<Options>(`/tenant/${tenantId}/operating-model`, { token });
      setData(result);
      setModel(result.tenant.operating_model);
      const owner =
        result.tenant.primary_owner_user_id ?? (user?.role === 'TENANT_ADMIN' ? user.id : '');
      setOwnerId(owner);
      setEmployeeId(
        result.employees.find((e) => e.owner_user_id === owner && e.is_active)?.id ?? '',
      );
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo consultar la modalidad.');
    }
  }, [token, tenantId, user]);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async () => {
    if (!token || saving) return;
    if (model === 'SOLO_PROVIDER' && (!ownerId || !employeeId)) {
      setError('Selecciona el propietario y su perfil profesional.');
      return;
    }
    if (reason.trim().length < 3) {
      setError('Explica el motivo del cambio.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiFetch(`/tenant/${tenantId}/operating-model`, {
        token,
        method: 'PATCH',
        body: JSON.stringify({
          operating_model: model,
          ...(ownerId ? { primary_owner_user_id: ownerId } : {}),
          ...(employeeId ? { employee_id: employeeId } : {}),
          reason: reason.trim(),
        }),
      });
      await load();
      await refresh();
      setEditing(false);
      setReason('');
      onChanged?.();
      toast.success('Modalidad actualizada. Se conservaron las citas y el plan.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar la modalidad.');
    } finally {
      setSaving(false);
    }
  };
  const fieldClass = 'mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm';
  return (
    <section
      aria-label="Modalidad del negocio"
      className="space-y-3 rounded-2xl border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-fg-strong">
            Modalidad:{' '}
            {data
              ? data.tenant.operating_model === 'SOLO_PROVIDER'
                ? 'Individual'
                : 'Equipo'
              : 'Cargando…'}
          </h3>
          <p className="text-sm text-muted">
            {data?.tenant.operating_model === 'SOLO_PROVIDER'
              ? 'El propietario es el único profesional activo.'
              : 'Gestión de profesionales y administradores según el plan.'}{' '}
            El plan y las citas se conservan al convertir.
          </p>
        </div>
        {data?.can_manage && (
          <button
            type="button"
            disabled={!canConfigure || !data.tenant.is_active || saving}
            onClick={() => setEditing(!editing)}
            className="rounded-xl border border-border px-3 py-2 text-sm disabled:opacity-50"
          >
            {editing ? 'Cerrar cambios' : 'Cambiar modalidad o propietario'}
          </button>
        )}
      </div>
      {data?.tenant.primary_owner_user_id && (
        <p className="text-sm">
          Propietario:{' '}
          {data.administrators.find((a) => a.id === data.tenant.primary_owner_user_id)?.name ??
            'Asignado'}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}{' '}
          {!data && (
            <button type="button" className="underline" onClick={() => void load()}>
              Reintentar
            </button>
          )}
        </p>
      )}
      {editing && data && (
        <fieldset
          disabled={saving || !canConfigure}
          className="space-y-3 border-t border-border pt-3 disabled:opacity-60"
        >
          <label className="block text-sm">
            Modalidad
            <select
              aria-label="Nueva modalidad"
              value={model}
              onChange={(e) => setModel(e.target.value as OperatingModel)}
              className={fieldClass}
            >
              <option value="TEAM">Equipo</option>
              <option value="SOLO_PROVIDER">Individual</option>
            </select>
          </label>
          <label className="block text-sm">
            Propietario
            <select
              aria-label="Propietario"
              value={ownerId}
              onChange={(e) => {
                setOwnerId(e.target.value);
                setEmployeeId(
                  data.employees.find((x) => x.owner_user_id === e.target.value && x.is_active)
                    ?.id ?? '',
                );
              }}
              className={fieldClass}
              disabled={user?.role !== 'SUPER_ADMIN'}
            >
              <option value="">Seleccionar administrador</option>
              {data.administrators.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.email}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Perfil profesional vinculado{model === 'TEAM' ? ' (opcional)' : ''}
            <select
              aria-label="Perfil profesional vinculado"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className={fieldClass}
            >
              <option value="">Seleccionar profesional</option>
              {data.employees
                .filter((e) => e.is_active)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </label>
          <p className="text-xs text-muted">
            Para pasar a individual debe quedar un único profesional activo y no puede haber citas
            futuras pendientes de otros profesionales. No se eliminan historiales. La administración
            de Bukky puede sustituir al propietario seleccionando explícitamente su perfil.
          </p>
          <label className="block text-sm">
            Motivo del cambio
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              className={fieldClass}
            />
          </label>
          <button
            type="button"
            onClick={() => void save()}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-accent-text"
          >
            {saving ? 'Guardando…' : 'Guardar modalidad'}
          </button>
        </fieldset>
      )}
    </section>
  );
}
