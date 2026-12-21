export type BillingLimits = {
  active_admins: number;
  active_employees: number;
  active_services: number;
  monthly_bookings: number;
  locations: number;
};
export type BillingPrice = {
  id: string;
  interval: 'MONTH' | 'YEAR';
  currency: string;
  amount_minor: number;
};
export type BillingPlan = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  is_public: boolean;
  trial_days: number;
  sort_order: number;
  limits: BillingLimits;
  features: Record<string, boolean | number>;
  prices: BillingPrice[];
};
export type BillingInvoice = {
  id: string;
  number: string;
  status: string;
  currency: string;
  total_minor: number;
  discount_minor: number;
  coupon_code: string | null;
  document_generated_at: string | null;
  due_at: string;
  paid_at: string | null;
};
export type BillingPayment = {
  id: string;
  invoice_id: string;
  amount_minor: number;
  currency: string;
  provider_reference: string;
  method: 'BANK_TRANSFER' | 'CASH' | 'CARD_EXTERNAL' | 'ZELLE' | 'MOBILE_PAYMENT' | 'OTHER';
  paid_at: string | null;
};
export type BillingEvent = {
  id: string;
  type: string;
  message: string;
  created_at: string;
  metadata: Record<string, unknown>;
};
export type BillingContext = {
  tenant: { id: string; name: string; slug: string };
  account: {
    id: string;
    status: string;
    billing_email: string | null;
    legal_name: string | null;
    tax_id: string | null;
    country_code: string;
    timezone: string;
    currency: string;
  };
  subscription: null | {
    id: string;
    status: string;
    current_period_start: string;
    current_period_end: string;
    trial_end_at: string | null;
    grace_end_at: string | null;
    limits_snapshot: BillingLimits;
    features_snapshot: Record<string, boolean | number>;
    plan: BillingPlan;
    pending_plan_id?: string | null;
    pending_change_at?: string | null;
  };
  usage: BillingLimits | null;
  invoices: BillingInvoice[];
  payments: BillingPayment[];
  events: BillingEvent[];
  plans: BillingPlan[];
};

export type BillingCoupon = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  discount_type: 'PERCENT' | 'FIXED';
  discount_value: number;
  is_active: boolean;
  valid_from: string | null;
  valid_until: string | null;
  max_redemptions: number | null;
  redemption_count: number;
};

export type BillingPlatformOverview = {
  summary: {
    trials_active: string;
    subscriptions_active: string;
    past_due: string;
    canceled: string;
    invoices_open: string;
    outstanding_minor: string;
    collected_minor: string;
    mrr_minor: string;
    converted_accounts: string;
  };
  by_plan: Array<{ code: string; name: string; count: number }>;
  upcoming: Array<{
    tenant_id: string;
    tenant_name: string;
    status: string;
    current_period_end: string;
    plan_name: string;
  }>;
};

export type BillingInvoiceDocument = {
  document: { kind: 'INTERNAL_COMMERCIAL_DOCUMENT'; fiscal: false; disclaimer: string };
  invoice: BillingInvoice & {
    created_at: string;
    subtotal_minor: number;
    tax_minor: number;
    tenant_id: string;
    tenant_name: string;
    tenant_slug: string;
    legal_name: string | null;
    billing_email: string | null;
    tax_id: string | null;
    country_code: string | null;
    address_line: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    postal_code: string | null;
    phone: string | null;
    public_email: string | null;
  };
  items: Array<{
    id: string;
    description: string;
    quantity: number;
    unit_amount_minor: number;
    amount_minor: number;
  }>;
  payments: BillingPayment[];
};

export type PlatformApiKey = {
  id: string;
  name: string;
  note: string;
  prefix: string;
  scopes: string[];
  allowed_origins: string[];
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
  secret?: string;
};
