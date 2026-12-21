import { BadRequestException, ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  PaymentMethod,
  PaymentPrice,
  PaymentRate,
  PaymentSnapshot,
  PaymentField,
  PaymentOption,
} from './payment-method.entity';
import { normalizeCurrency, normalizeMoney } from '../common/money/money.util';

export const PAYMENT_TEMPLATES = [
  {
    code: 'CASH',
    name: 'Efectivo',
    icon_name: 'Banknote',
    currencies: ['USD', 'VES'],
    labels: [],
    is_active: true,
  },
  {
    code: 'TRANSFER',
    name: 'Transferencia bancaria',
    icon_name: 'Landmark',
    currencies: ['USD', 'VES'],
    labels: ['Banco', 'Titular', 'Cuenta o IBAN', 'Identificación'],
    is_active: false,
  },
  {
    code: 'ZELLE',
    name: 'Zelle',
    icon_name: 'Wallet',
    currencies: ['USD'],
    labels: ['Correo o teléfono', 'Destinatario'],
    is_active: false,
  },
  {
    code: 'PAGO_MOVIL',
    name: 'Pago móvil',
    icon_name: 'Smartphone',
    currencies: ['VES'],
    labels: ['Banco', 'Teléfono', 'Cédula o RIF', 'Titular'],
    is_active: false,
  },
  {
    code: 'INSURANCE',
    name: 'Seguro médico',
    icon_name: 'ShieldCheck',
    currencies: ['USD', 'VES'],
    labels: [],
    is_active: false,
  },
];
export async function provisionPaymentMethods(m: EntityManager, tenantId: string) {
  for (const template of PAYMENT_TEMPLATES) {
    await m
      .createQueryBuilder()
      .insert()
      .into(PaymentMethod)
      .values({
        tenant_id: tenantId,
        code: template.code,
        name: template.name,
        icon_name: template.icon_name,
        currencies: template.currencies,
        is_active: template.is_active,
        requires_confirmation: template.code === 'INSURANCE',
        has_options: template.code === 'INSURANCE',
        fields: template.labels.map((label) => ({ label, value: '' })),
        options: [],
        instructions: template.code === 'CASH' ? 'Paga directamente en el establecimiento.' : '',
        conditions: '',
      })
      .orIgnore()
      .execute();
  }
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('La configuración de pago no es válida.');
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, required = false): string {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim()))
    throw new BadRequestException('Revisa los nombres, datos e instrucciones de pago.');
  return value.trim();
}
export function paymentImage(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const url = text(value, 2048);
  if (!/^https?:\/\//i.test(url))
    throw new BadRequestException('La imagen debe ser una URL http o https.');
  try {
    new URL(url);
  } catch {
    throw new BadRequestException('La URL de la imagen no es válida.');
  }
  return url;
}
function fields(value: unknown): PaymentField[] {
  if (!Array.isArray(value) || value.length > 20)
    throw new BadRequestException('Admite hasta 20 datos de pago.');
  return value.map((v) => {
    const f = object(v);
    return { label: text(f.label, 80, true), value: text(f.value, 500) };
  });
}
export function normalizeMethod(value: unknown, previous?: PaymentMethod) {
  const v = object(value);
  if (
    typeof v.is_active !== 'boolean' ||
    typeof v.requires_confirmation !== 'boolean' ||
    typeof v.has_options !== 'boolean'
  )
    throw new BadRequestException('Indica el estado y la confirmación del método.');
  if (!Array.isArray(v.currencies) || !v.currencies.length || v.currencies.length > 12)
    throw new BadRequestException('Selecciona entre una y doce monedas.');
  const currencies = [...new Set(v.currencies.map((c) => normalizeCurrency(text(c, 3, true))))];
  if (!Array.isArray(v.options) || v.options.length > 100)
    throw new BadRequestException('Admite hasta 100 opciones por método.');
  const ids = new Set<string>();
  const names = new Set<string>();
  const options: PaymentOption[] = v.options.map((raw) => {
    const o = object(raw);
    const id = o.id ? text(o.id, 36, true) : randomUUID();
    if (o.id && !previous?.options.some((p) => p.id === id))
      throw new BadRequestException('La opción no pertenece a este método.');
    if (ids.has(id)) throw new BadRequestException('Hay opciones repetidas.');
    ids.add(id);
    const name = text(o.name, 120, true);
    if (names.has(name.toLowerCase()))
      throw new BadRequestException('Los nombres de las opciones deben ser únicos.');
    names.add(name.toLowerCase());
    if (typeof o.is_active !== 'boolean')
      throw new BadRequestException('Indica si la opción está habilitada.');
    return {
      id,
      name,
      is_active: o.is_active,
      image_url: paymentImage(o.image_url),
      instructions: text(o.instructions ?? '', 2000),
      conditions: text(o.conditions ?? '', 2000),
      fields: fields(o.fields ?? []),
    };
  });
  return {
    name: text(v.name, 120, true),
    is_active: v.is_active,
    requires_confirmation: v.requires_confirmation,
    has_options: v.has_options,
    icon_name: text(v.icon_name ?? 'Wallet', 64, true),
    image_url: paymentImage(v.image_url),
    instructions: text(v.instructions ?? '', 2000),
    conditions: text(v.conditions ?? '', 2000),
    fields: fields(v.fields ?? []),
    options,
    currencies,
  };
}
type PricedService = {
  price: string;
  currency: string;
  payment_prices?: PaymentPrice[] | null;
  payment_rates?: PaymentRate[] | null;
};
export function paymentChoices(
  service: PricedService,
  methods: PaymentMethod[],
): PaymentSnapshot[] {
  const bases = service.payment_prices?.length
    ? service.payment_prices
    : [{ currency: service.currency, price: service.price }];
  const rates =
    service.payment_rates ??
    methods
      .filter((m) => m.code === 'CASH')
      .map((m) => ({ method_id: m.id, option_id: null, currency: service.currency, price: null }));
  return rates.flatMap((rate) => {
    const method = methods.find((m) => m.id === rate.method_id && m.is_active);
    if (!method) return [];
    const option = rate.option_id
      ? method.options.find((o) => o.id === rate.option_id && o.is_active)
      : null;
    if (
      (method.has_options && !option) ||
      (!method.has_options && rate.option_id) ||
      (service.payment_rates !== null &&
        service.payment_rates !== undefined &&
        !method.currencies.includes(rate.currency))
    )
      return [];
    const price = rate.price ?? bases.find((p) => p.currency === rate.currency)?.price;
    if (price === undefined) return [];
    return [
      {
        method_id: method.id,
        option_id: option?.id ?? null,
        method_name: method.name,
        option_name: option?.name ?? null,
        icon_name: method.icon_name,
        image_url: option?.image_url ?? method.image_url,
        fields: [...method.fields, ...(option?.fields ?? [])].filter((f) => f.value.trim()),
        instructions: [method.instructions, option?.instructions].filter(Boolean).join('\n'),
        conditions: [method.conditions, option?.conditions].filter(Boolean).join('\n'),
        requires_confirmation: method.requires_confirmation,
        currency: rate.currency,
        unit_price: normalizeMoney(price),
      },
    ];
  });
}
export function normalizePricing(prices: unknown, rates: unknown, methods: PaymentMethod[]) {
  if (
    !Array.isArray(prices) ||
    !prices.length ||
    prices.length > 12 ||
    !Array.isArray(rates) ||
    !rates.length ||
    rates.length > 500
  )
    throw new BadRequestException(
      'Define precios base y al menos una forma de pago para el servicio.',
    );
  const currencies = new Set<string>();
  const payment_prices: PaymentPrice[] = prices.map((raw) => {
    const p = object(raw);
    const currency = normalizeCurrency(text(p.currency, 3, true));
    if (currencies.has(currency))
      throw new BadRequestException('No repitas la moneda del precio base.');
    currencies.add(currency);
    const price = normalizeMoney(text(String(p.price), 20, true));
    if (Number(price) > 99999999.99) throw new BadRequestException('El precio es demasiado alto.');
    return { currency, price };
  });
  const keys = new Set<string>();
  const payment_rates: PaymentRate[] = rates.map((raw) => {
    const r = object(raw);
    const method_id = text(r.method_id, 36, true);
    const option_id = r.option_id ? text(r.option_id, 36, true) : null;
    const currency = normalizeCurrency(text(r.currency, 3, true));
    const key = [method_id, option_id, currency].join(':');
    if (keys.has(key))
      throw new BadRequestException('No repitas una combinación de método, opción y moneda.');
    keys.add(key);
    const method = methods.find((m) => m.id === method_id);
    if (
      !method ||
      !method.currencies.includes(currency) ||
      !currencies.has(currency) ||
      (method.has_options ? !method.options.some((o) => o.id === option_id) : Boolean(option_id))
    )
      throw new BadRequestException(
        'Revisa los métodos, opciones y monedas admitidos por el servicio.',
      );
    const price =
      r.price === null || r.price === undefined || r.price === ''
        ? null
        : normalizeMoney(typeof r.price === 'number' ? r.price : text(r.price, 20, true));
    if (price && Number(price) > 99999999.99)
      throw new BadRequestException('El precio es demasiado alto.');
    return { method_id, option_id, currency, price };
  });
  if (
    !paymentChoices(
      {
        price: payment_prices[0].price,
        currency: payment_prices[0].currency,
        payment_prices,
        payment_rates,
      },
      methods,
    ).length
  )
    throw new BadRequestException(
      'Habilita al menos una forma de pago utilizable para este servicio.',
    );
  return {
    payment_prices,
    payment_rates,
    price: payment_prices[0].price,
    currency: payment_prices[0].currency,
  };
}
export function selectPayment(
  choices: PaymentSnapshot[],
  dto: {
    payment_method_id?: string;
    payment_option_id?: string;
    payment_currency?: string;
    expected_unit_price?: string;
  },
) {
  const chosen =
    !dto.payment_method_id &&
    !dto.payment_option_id &&
    !dto.payment_currency &&
    choices.length === 1
      ? choices[0]
      : choices.find(
          (c) =>
            c.method_id === dto.payment_method_id &&
            c.option_id === (dto.payment_option_id ?? null) &&
            c.currency === dto.payment_currency,
        );
  if (!chosen)
    throw new BadRequestException(
      'Selecciona un método de pago, su opción y moneda admitidos por este servicio.',
    );
  if (
    dto.expected_unit_price !== undefined &&
    normalizeMoney(dto.expected_unit_price) !== chosen.unit_price
  )
    throw new ConflictException(
      'El precio cambió. Revisa el importe actualizado antes de confirmar.',
    );
  return chosen;
}
