import type { BillingAccountStatus } from '../billing/entities/billing-account.entity';

export type TenantOperationalSummary = {
  administrators: number;
  active_administrators: number;
  employees: number;
  active_employees: number;
  services: number;
  active_services: number;
  customers: number;
  repeat_customers: number;
  bookings: number;
  active_bookings: number;
  completed_bookings: number;
  cancelled_bookings: number;
  no_show_bookings: number;
  operational_revenue: Array<{ currency: string; total: string }>;
  last_activity_at: string | null;
};

export type TenantBillingSummary = {
  account_id: string;
  status: BillingAccountStatus;
  billing_email: string | null;
  legal_name: string | null;
  tax_id: string | null;
  country_code: string;
  currency: string;
  timezone: string;
  plan: null | { id: string; name: string | null; code: string | null };
  subscription: null | {
    id: string;
    status: string | null;
    current_period_end: Date | null;
  };
  outstanding_balance_minor: number;
};
