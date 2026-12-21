import { apiFetch } from '@/modules/http/services/api';
import type { CustomerDetail, ListCustomersResponse } from '@/types/customer.types';

export const customersService = {
  findAll: async (
    query: { q?: string; sort?: string; page?: number; limit?: number; location_id?: string },
    token: string,
  ): Promise<ListCustomersResponse> => {
    const params = new URLSearchParams();
    if (query.q) params.set('q', query.q);
    if (query.location_id) params.set('location_id', query.location_id);
    if (query.sort) params.set('sort', query.sort);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    return apiFetch<ListCustomersResponse>(`/customers?${params.toString()}`, {
      method: 'GET',
      token,
    });
  },

  findOne: async (
    id: string,
    token: string,
    locationId?: string,
    page = 1,
  ): Promise<CustomerDetail> => {
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (locationId) params.set('location_id', locationId);
    return apiFetch<CustomerDetail>(`/customers/${encodeURIComponent(id)}?${params}`, {
      method: 'GET',
      token,
    });
  },
};
