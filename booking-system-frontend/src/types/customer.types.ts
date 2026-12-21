import type { Booking } from './booking.types';

export type Customer = {
  id: string;
  tenant_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  phone_country_iso2: string | null;
  phone_national_number: string | null;
  phone_e164: string | null;
  first_booking_at: string | null;
  last_booking_at: string | null;
  total_bookings: number;
  completed_bookings: number;
  cancelled_bookings: number;
  no_show_bookings: number;
  total_spent: string | null;
  spent_by_currency: Array<{ currency: string; amount: string }>;
  registered_user_id: string | null;
};

export type CustomerDetail = Customer & {
  bookings: Booking[];
  pagination: { page: number; total_pages: number; total: number; limit: number };
};

export type ListCustomersResponse = {
  data: Customer[];
  pagination: { page: number; limit: number; total: number; total_pages: number };
  summary: {
    total_customers: number;
    repeat_customers: number;
    value_by_currency: Array<{ currency: string; amount: string }>;
  };
};
