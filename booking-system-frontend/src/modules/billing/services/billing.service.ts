import { apiFetch } from '@/modules/http/services/api';
import type {
  BillingContext,
  BillingInvoice,
  BillingInvoiceDocument,
  BillingPlan,
  BillingPlatformOverview,
  BillingCoupon,
  PlatformApiKey,
} from '@/types/billing.types';

export const billingService = {
  listApiKeys: (token: string) => apiFetch<PlatformApiKey[]>('/api-keys', { method: 'GET', token }),
  createApiKey: (
    payload: { name: string; note: string; allowed_origins?: string[]; expires_at?: string },
    token: string,
  ) =>
    apiFetch<PlatformApiKey>('/api-keys', { method: 'POST', token, body: JSON.stringify(payload) }),
  revokeApiKey: (id: string, token: string) =>
    apiFetch<PlatformApiKey>(`/api-keys/${encodeURIComponent(id)}/revoke`, {
      method: 'PATCH',
      token,
    }),
  listPlans: (token: string) => apiFetch<BillingPlan[]>('/billing/plans', { method: 'GET', token }),
  updatePlan: (planId: string, payload: Record<string, unknown>, token: string) =>
    apiFetch(`/billing/plans/${encodeURIComponent(planId)}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    }),
  getMine: (token: string) => apiFetch<BillingContext>('/billing/me', { method: 'GET', token }),
  requestPlanChange: (planPriceId: string, interval: 'MONTH' | 'YEAR', token: string) =>
    apiFetch<{
      requested: true;
      plan: string;
      interval: 'MONTH' | 'YEAR';
      request_kind: 'UPGRADE' | 'PLAN_CHANGE';
    }>('/billing/me/request-plan-change', {
      method: 'POST',
      token,
      body: JSON.stringify({ plan_price_id: planPriceId, interval }),
    }),
  getPlatformOverview: (token: string) =>
    apiFetch<BillingPlatformOverview>('/billing/platform-overview', { method: 'GET', token }),
  getInvoiceDocument: (invoiceId: string, token: string) =>
    apiFetch<BillingInvoiceDocument>(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/document`,
      { method: 'GET', token },
    ),
  getTenant: (tenantId: string, token: string) =>
    apiFetch<BillingContext>(`/billing/tenants/${encodeURIComponent(tenantId)}`, {
      method: 'GET',
      token,
    }),
  selectPlan: (planPriceId: string, interval: 'MONTH' | 'YEAR', token: string, tenantId?: string) =>
    apiFetch<BillingInvoice>(
      tenantId
        ? `/billing/tenants/${encodeURIComponent(tenantId)}/select-plan`
        : '/billing/me/select-plan',
      { method: 'POST', token, body: JSON.stringify({ plan_price_id: planPriceId, interval }) },
    ),
  recordManualPayment: (
    tenantId: string,
    invoiceId: string,
    reference: string,
    token: string,
    amountMinor: number,
    method: string,
    paidAt?: string,
    note?: string,
  ) =>
    apiFetch(`/billing/tenants/${encodeURIComponent(tenantId)}/manual-payment`, {
      method: 'POST',
      token,
      body: JSON.stringify({
        invoice_id: invoiceId,
        reference,
        amount_minor: amountMinor,
        method,
        paid_at: paidAt,
        note,
      }),
    }),
  manualUpgrade: (
    tenantId: string,
    payload: {
      plan_price_id: string;
      interval: 'MONTH' | 'YEAR';
      coupon_code?: string;
      payment: {
        reference: string;
        amount_minor: number;
        method: string;
        paid_at?: string;
        note?: string;
      };
    },
    token: string,
  ) =>
    apiFetch(`/billing/tenants/${encodeURIComponent(tenantId)}/manual-upgrade`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    }),
  listCoupons: (token: string) =>
    apiFetch<BillingCoupon[]>('/billing/coupons', { method: 'GET', token }),
  createCoupon: (payload: Record<string, unknown>, token: string) =>
    apiFetch<BillingCoupon>('/billing/coupons', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    }),
  updateCoupon: (couponId: string, payload: Record<string, unknown>, token: string) =>
    apiFetch<BillingCoupon>(`/billing/coupons/${encodeURIComponent(couponId)}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    }),
  updateAccount: (tenantId: string, payload: Record<string, unknown>, token: string) =>
    apiFetch(`/billing/tenants/${encodeURIComponent(tenantId)}/account`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    }),
  downloadInvoicePdf: (invoiceId: string, token: string) =>
    apiFetch<Blob>(`/billing/invoices/${encodeURIComponent(invoiceId)}/pdf`, {
      method: 'GET',
      token,
      responseType: 'blob',
    }),
  assignPlan: (
    tenantId: string,
    planId: string,
    interval: 'MONTH' | 'YEAR',
    token: string,
    reason?: string,
    effective: 'IMMEDIATE' | 'END_OF_PERIOD' = 'IMMEDIATE',
  ) =>
    apiFetch(`/billing/tenants/${encodeURIComponent(tenantId)}/assign-plan`, {
      method: 'POST',
      token,
      body: JSON.stringify({ plan_id: planId, interval, reason, effective }),
    }),
  manageSubscription: (
    tenantId: string,
    payload: { action: string; reason: string; days?: number },
    token: string,
  ) =>
    apiFetch(`/billing/tenants/${encodeURIComponent(tenantId)}/manage-subscription`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    }),
};
