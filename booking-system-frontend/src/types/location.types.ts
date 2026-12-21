export type BusinessHours = {
  day_of_week: number;
  is_open: boolean;
  intervals: Array<{ start: string; end: string }>;
};
export type Location = {
  id: string;
  tenant_id: string;
  name: string;
  slug: string;
  is_primary: boolean;
  is_active: boolean;
  is_public: boolean;
  address_line: string;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  latitude: string;
  longitude: string;
  timezone: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  arrival_instructions: string | null;
  business_hours: BusinessHours[];
};
export type LocationAssignments = {
  services: Array<{
    id: string;
    name: string;
    is_active: boolean;
    image_url?: string | null;
    icon_name?: string | null;
  }>;
  employees: Array<{
    id: string;
    name: string;
    email: string;
    is_active: boolean;
    avatar_url?: string | null;
  }>;
  service_ids: string[];
  employee_ids: string[];
};
