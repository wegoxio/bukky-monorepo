import { apiFetch } from '@/modules/http/services/api';
import type { Location, LocationAssignments } from '@/types/location.types';
const suffix = (tenantId?: string) =>
  tenantId ? `?tenant_id=${encodeURIComponent(tenantId)}` : '';
export const locationsService = {
  list: (token: string, tenantId?: string) =>
    apiFetch<Location[]>(`/locations${suffix(tenantId)}`, { method: 'GET', token }),
  create: (payload: Record<string, unknown>, token: string, tenantId?: string) =>
    apiFetch<Location>(`/locations${suffix(tenantId)}`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: Record<string, unknown>, token: string, tenantId?: string) =>
    apiFetch<Location>(`/locations/${id}${suffix(tenantId)}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    }),
  assignments: (id: string, token: string, tenantId?: string) =>
    apiFetch<LocationAssignments>(`/locations/${id}/assignments${suffix(tenantId)}`, {
      method: 'GET',
      token,
    }),
  updateAssignments: (
    id: string,
    payload: { service_ids: string[]; employee_ids: string[] },
    token: string,
    tenantId?: string,
  ) =>
    apiFetch<LocationAssignments>(`/locations/${id}/assignments${suffix(tenantId)}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    }),
};
