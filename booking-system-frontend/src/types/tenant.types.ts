export type OperatingModel = 'TEAM' | 'SOLO_PROVIDER';
export type Tenant = {
  setup_required?: boolean;
  setup_completed_at?: string | null;
  operating_model: OperatingModel;
  primary_owner_user_id: string | null;
  invitation_status?: 'SENT' | 'FAILED';
  id: string;
  created_at: string;
  updated_at: string;
  name: string;
  slug: string;
  is_active: boolean;
  address_line: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  phone: string | null;
  public_email: string | null;
  tenant_logo_url?: string | null;
  tenant_favicon_url?: string | null;
  operational_summary?: TenantOperationalSummary;
};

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

export type TenantBusinessOverview = {
  tenant: Tenant;
  operational_summary: TenantOperationalSummary;
  configuration_health: {
    has_administrator: boolean;
    has_active_employee: boolean;
    has_active_service: boolean;
    has_schedule: boolean;
    has_public_contact: boolean;
    has_branding: boolean;
    ready_for_public_booking: boolean;
    has_commercial_coverage: boolean;
    has_booking_quota: boolean;
    has_public_location_assignments: boolean;
    has_payment_method: boolean;
  };
  public_booking: { path: string; enabled: boolean };
  administrators: Array<{
    id: string;
    name: string;
    email: string;
    is_active: boolean;
    email_verified_at: string | null;
    invited_at: string | null;
    onboarding_completed_at: string | null;
    last_login_at: string | null;
  }>;
  recent_bookings: Array<{
    id: string;
    customer_name: string;
    customer_email: string | null;
    status: string;
    start_at_utc: string;
    total_price: string;
    currency: string;
    employee_name: string;
    service_names: string;
  }>;
  recent_activity: Array<{
    id: string;
    action: string;
    message: string | null;
    created_at: string;
    actor_name: string | null;
  }>;
  billing_summary: null | {
    account_id: string;
    status: 'NOT_CONFIGURED' | 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED';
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
      current_period_end: string | null;
    };
    outstanding_balance_minor: number;
  };
};

export type TenantPage = {
  data: Tenant[];
  pagination: { page: number; limit: number; total: number; total_pages: number };
};

export type CreateTenantPayload = {
  operating_model?: OperatingModel;
  owner_name?: string;
  owner_email?: string;
  name: string;
  slug: string;
  initial_plan_id: string | null;
  initial_plan_interval?: 'MONTH' | 'YEAR';
  initial_plan_reason?: string;
};

export type UpdateTenantPayload = Partial<Pick<CreateTenantPayload, 'name' | 'slug'>> & {
  is_active?: boolean;
  address_line?: string;
  city?: string;
  state?: string;
  country?: string;
  postal_code?: string;
  phone?: string;
  public_email?: string;
};

export type TenantFormState = {
  operating_model: OperatingModel;
  name: string;
  slug: string;
  is_active: boolean;
  initial_plan_id: string | null;
  initial_plan_interval: 'MONTH' | 'YEAR';
  initial_plan_reason: string;
};

export const emptyForm: TenantFormState = {
  operating_model: 'TEAM',
  name: '',
  slug: '',
  is_active: true,
  initial_plan_id: null,
  initial_plan_interval: 'MONTH',
  initial_plan_reason: 'Alta comercial acordada durante la creación del negocio',
};

export interface TenantsTableProps {
  tenants: Tenant[];
  onOpen: (tenant: Tenant) => void;
  onEdit: (tenant: Tenant) => void;
  onDeactivate: (tenant: Tenant) => void;
}
