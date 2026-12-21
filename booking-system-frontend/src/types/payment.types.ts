export type PaymentField = { label: string; value: string };
export type PaymentOption = {
  id?: string;
  name: string;
  is_active: boolean;
  image_url: string | null;
  fields: PaymentField[];
  instructions: string;
  conditions: string;
};
export type PaymentMethod = {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  requires_confirmation: boolean;
  has_options: boolean;
  icon_name: string;
  image_url: string | null;
  fields: PaymentField[];
  options: PaymentOption[];
  instructions: string;
  conditions: string;
  currencies: string[];
};
export type PaymentPrice = { currency: string; price: string };
export type PaymentRate = {
  method_id: string;
  option_id: string | null;
  currency: string;
  price: string | null;
};
export type PaymentSnapshot = {
  method_id: string;
  option_id: string | null;
  method_name: string;
  option_name: string | null;
  icon_name: string;
  image_url: string | null;
  fields: PaymentField[];
  instructions: string;
  conditions: string;
  requires_confirmation: boolean;
  currency: string;
  unit_price: string;
};
export const paymentKey = (p: PaymentSnapshot) =>
  [p.method_id, p.option_id ?? '', p.currency].join(':');
export function paymentPayload(p: PaymentSnapshot | null | undefined) {
  return p
    ? {
        payment_method_id: p.method_id,
        payment_option_id: p.option_id ?? undefined,
        payment_currency: p.currency,
        expected_unit_price: p.unit_price,
      }
    : {};
}
