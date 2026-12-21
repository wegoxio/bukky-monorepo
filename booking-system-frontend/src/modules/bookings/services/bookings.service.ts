import { apiFetch } from '@/modules/http/services/api';
import type {
  AvailabilityQuery,
  AvailabilityResponse,
  Booking,
  CreateEmployeeTimeOffPayload,
  CreateBookingPayload,
  EmployeeTimeOffRecord,
  EmployeeScheduleResponse,
  ListBookingsQuery,
  ListBookingsResponse,
  PublicBookingConfirmation,
  PublicBookingEmployee,
  PublicBookingManagement,
  PublicBookingService,
  RescheduleBookingPayload,
  ReschedulePublicBookingPayload,
  SetEmployeeSchedulePayload,
  UpdateBookingStatusPayload,
  UpdatePublicBookingDetailsPayload,
} from '@/types/booking.types';
import type { Employee } from '@/types/employee.types';

function toQueryString(params: Record<string, string | undefined>) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (!value || value.trim().length === 0) return;
    searchParams.set(key, value);
  });
  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

export const bookingsService = {
  findPublicLocations: async (tenantSlug: string) =>
    apiFetch<
      Array<{
        id: string;
        name: string;
        address_line: string;
        city?: string | null;
        timezone: string;
        phone?: string | null;
        arrival_instructions?: string | null;
        latitude: string;
        longitude: string;
        is_primary: boolean;
      }>
    >(`/public/tenants/${encodeURIComponent(tenantSlug)}/bookings/locations`, { method: 'GET' }),

  findPublicServices: async (
    tenantSlug: string,
    locationId?: string,
  ): Promise<PublicBookingService[]> => {
    return apiFetch<PublicBookingService[]>(
      `/public/tenants/${encodeURIComponent(tenantSlug)}/bookings/services${toQueryString({ location_id: locationId })}`,
      {
        method: 'GET',
      },
    );
  },

  findPublicEligibleEmployees: async (
    tenantSlug: string,
    serviceIds: string[],
    locationId: string,
  ): Promise<PublicBookingEmployee[]> => {
    const query = toQueryString({
      service_ids: serviceIds.join(','),
      location_id: locationId,
    });
    return apiFetch<PublicBookingEmployee[]>(
      `/public/tenants/${encodeURIComponent(tenantSlug)}/bookings/eligible-employees${query}`,
      {
        method: 'GET',
      },
    );
  },

  getPublicAvailability: async (
    tenantSlug: string,
    query: AvailabilityQuery,
  ): Promise<AvailabilityResponse> => {
    const queryString = toQueryString({
      employee_id: query.employee_id,
      location_id: query.location_id,
      service_ids: query.service_ids.join(','),
      date: query.date,
      timezone: query.timezone,
      party_size: query.party_size ? String(query.party_size) : undefined,
    });
    return apiFetch<AvailabilityResponse>(
      `/public/tenants/${encodeURIComponent(tenantSlug)}/bookings/availability${queryString}`,
      {
        method: 'GET',
      },
    );
  },

  createPublic: async (
    tenantSlug: string,
    payload: CreateBookingPayload,
    idempotencyKey: string,
  ): Promise<PublicBookingConfirmation> => {
    return apiFetch<PublicBookingConfirmation>(
      `/public/tenants/${encodeURIComponent(tenantSlug)}/bookings`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { 'Idempotency-Key': idempotencyKey },
      },
    );
  },

  findPublicBookingByToken: async (token: string): Promise<PublicBookingManagement> => {
    return apiFetch<PublicBookingManagement>(
      `/public/bookings/manage/${encodeURIComponent(token)}`,
      {
        method: 'GET',
      },
    );
  },

  getPublicBookingManagementAvailability: async (
    token: string,
    query: Pick<AvailabilityQuery, 'date' | 'timezone'>,
  ): Promise<AvailabilityResponse> => {
    const queryString = toQueryString({
      date: query.date,
      timezone: query.timezone,
    });
    return apiFetch<AvailabilityResponse>(
      `/public/bookings/manage/${encodeURIComponent(token)}/availability${queryString}`,
      {
        method: 'GET',
      },
    );
  },

  reschedulePublicByToken: async (
    token: string,
    payload: ReschedulePublicBookingPayload,
    idempotencyKey: string,
  ): Promise<PublicBookingManagement> => {
    return apiFetch<PublicBookingManagement>(
      `/public/bookings/manage/${encodeURIComponent(token)}/reschedule`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
        headers: { 'Idempotency-Key': idempotencyKey },
      },
    );
  },

  updatePublicDetailsByToken: async (
    token: string,
    payload: UpdatePublicBookingDetailsPayload,
  ): Promise<PublicBookingManagement> => {
    return apiFetch<PublicBookingManagement>(
      `/public/bookings/manage/${encodeURIComponent(token)}/details`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    );
  },

  findEligibleEmployees: async (
    serviceIds: string[],
    locationId: string,
    token: string,
  ): Promise<Employee[]> => {
    const query = toQueryString({
      service_ids: serviceIds.join(','),
      location_id: locationId,
    });
    return apiFetch<Employee[]>(`/bookings/eligible-employees${query}`, {
      method: 'GET',
      token,
    });
  },

  getAvailability: async (
    query: AvailabilityQuery,
    token: string,
  ): Promise<AvailabilityResponse> => {
    const queryString = toQueryString({
      employee_id: query.employee_id,
      location_id: query.location_id,
      service_ids: query.service_ids.join(','),
      date: query.date,
      timezone: query.timezone,
      party_size: query.party_size ? String(query.party_size) : undefined,
    });
    return apiFetch<AvailabilityResponse>(`/bookings/availability${queryString}`, {
      method: 'GET',
      token,
    });
  },

  create: async (payload: CreateBookingPayload, token: string): Promise<Booking> => {
    const endpoint = payload.source === 'MANUAL' ? '/bookings/manual' : '/bookings';
    return apiFetch<Booking>(endpoint, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },

  findAll: async (query: ListBookingsQuery, token: string): Promise<ListBookingsResponse> => {
    const queryString = toQueryString({
      tenant_id: query.tenant_id,
      location_id: query.location_id,
      employee_id: query.employee_id,
      date: query.date,
      date_from: query.date_from,
      date_to: query.date_to,
      timezone: query.timezone,
      status: query.status,
      q: query.q,
      sort: query.sort,
      page: query.page ? String(query.page) : undefined,
      limit: query.limit ? String(query.limit) : undefined,
    });
    return apiFetch<ListBookingsResponse>(`/bookings${queryString}`, {
      method: 'GET',
      token,
    });
  },

  findOne: async (id: string, token: string): Promise<Booking> => {
    return apiFetch<Booking>(`/bookings/${id}`, {
      method: 'GET',
      token,
    });
  },

  getEmployeeSchedule: async (
    employeeId: string,
    locationId: string,
    token: string,
  ): Promise<EmployeeScheduleResponse> => {
    return apiFetch<EmployeeScheduleResponse>(
      `/bookings/employees/${employeeId}/schedule${toQueryString({ location_id: locationId })}`,
      {
        method: 'GET',
        token,
      },
    );
  },

  setEmployeeSchedule: async (
    employeeId: string,
    payload: SetEmployeeSchedulePayload,
    token: string,
  ): Promise<EmployeeScheduleResponse> => {
    return apiFetch<EmployeeScheduleResponse>(`/bookings/employees/${employeeId}/schedule`, {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    });
  },

  createEmployeeTimeOff: async (
    employeeId: string,
    payload: CreateEmployeeTimeOffPayload,
    token: string,
  ): Promise<EmployeeTimeOffRecord> => {
    return apiFetch<EmployeeTimeOffRecord>(`/bookings/employees/${employeeId}/time-off`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },

  removeEmployeeTimeOff: async (
    employeeId: string,
    timeOffId: string,
    token: string,
  ): Promise<{ id: string }> => {
    return apiFetch<{ id: string }>(`/bookings/employees/${employeeId}/time-off/${timeOffId}`, {
      method: 'DELETE',
      token,
    });
  },

  updateStatus: async (
    id: string,
    payload: UpdateBookingStatusPayload,
    token: string,
  ): Promise<Booking> => {
    return apiFetch<Booking>(`/bookings/${id}/status`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },

  reschedule: async (
    id: string,
    payload: RescheduleBookingPayload,
    token: string,
  ): Promise<Booking> => {
    return apiFetch<Booking>(`/bookings/${id}/reschedule`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
};
