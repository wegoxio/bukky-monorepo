import { BadRequestException, ConflictException } from '@nestjs/common';
import { normalizeMethod, normalizePricing, paymentChoices, selectPayment } from './payment-rules';
import { PaymentMethod } from './payment-method.entity';
const cash = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'CASH',
  name: 'Efectivo',
  is_active: true,
  requires_confirmation: false,
  has_options: false,
  currencies: ['USD', 'VES'],
  fields: [],
  options: [],
  instructions: 'En recepción',
  conditions: '',
  icon_name: 'Banknote',
  image_url: null,
} as unknown as PaymentMethod;
const insurance = {
  ...cash,
  id: '22222222-2222-4222-8222-222222222222',
  code: 'INSURANCE',
  name: 'Seguro médico',
  has_options: true,
  requires_confirmation: true,
  options: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Aseguradora A',
      is_active: true,
      fields: [{ label: 'Contacto', value: 'Recepción' }],
      instructions: 'Presenta autorización',
      conditions: 'Sujeto a revisión',
      image_url: null,
    },
  ],
};
const bases = [
  { currency: 'USD', price: '25' },
  { currency: 'VES', price: '1000' },
];
const rates = [
  { method_id: cash.id, option_id: null, currency: 'USD', price: null },
  { method_id: insurance.id, option_id: insurance.options[0].id, currency: 'USD', price: '32.50' },
];
describe('Tenant payment rules', () => {
  it('inherits base prices and permits different totals in the same currency', () => {
    const p = normalizePricing(bases, rates, [cash, insurance]);
    expect(paymentChoices(p, [cash, insurance]).map((c) => c.unit_price)).toEqual([
      '25.00',
      '32.50',
    ]);
  });
  it('preserves a zero override without interpreting it as missing', () => {
    const p = normalizePricing(bases, [{ ...rates[0], price: '0' }], [cash]);
    expect(paymentChoices(p, [cash])[0].unit_price).toBe('0.00');
  });
  it('requires an admitted option and rejects another tenant method', () => {
    expect(() => normalizePricing(bases, [{ ...rates[1], option_id: null }], [insurance])).toThrow(
      BadRequestException,
    );
    expect(() => normalizePricing(bases, rates, [cash])).toThrow(BadRequestException);
  });
  it('rejects duplicate combinations, negative prices and currencies not admitted by a method', () => {
    expect(() => normalizePricing(bases, [rates[0], rates[0]], [cash])).toThrow();
    expect(() =>
      normalizePricing([{ currency: 'USD', price: '-1' }], [rates[0]], [cash]),
    ).toThrow();
    expect(() =>
      normalizePricing(
        [{ currency: 'EUR', price: '10' }],
        [{ ...rates[0], currency: 'EUR' }],
        [cash],
      ),
    ).toThrow();
  });
  it('filters disabled methods and options without modifying saved snapshots', () => {
    const p = normalizePricing(bases, rates, [cash, insurance]);
    const snapshot = structuredClone(paymentChoices(p, [cash, insurance])[1]);
    expect(
      paymentChoices(p, [
        { ...cash, is_active: false },
        { ...insurance, options: insurance.options.map((o) => ({ ...o, is_active: false })) },
      ]),
    ).toEqual([]);
    expect(snapshot).toMatchObject({
      method_name: 'Seguro médico',
      option_name: 'Aseguradora A',
      requires_confirmation: true,
      unit_price: '32.50',
      instructions: 'En recepción\nPresenta autorización',
    });
  });
  it('requires an explicit selection when multiple choices exist and detects changed prices', () => {
    const choices = paymentChoices(normalizePricing(bases, rates, [cash, insurance]), [
      cash,
      insurance,
    ]);
    expect(() => selectPayment(choices, {})).toThrow();
    expect(() =>
      selectPayment(choices, {
        payment_method_id: cash.id,
        payment_currency: 'USD',
        expected_unit_price: '24',
      }),
    ).toThrow(ConflictException);
    expect(
      selectPayment(choices, {
        payment_method_id: insurance.id,
        payment_option_id: insurance.options[0].id,
        payment_currency: 'USD',
        expected_unit_price: '32.50',
      }).requires_confirmation,
    ).toBe(true);
  });
  it('preserves legacy services in their original currency', () => {
    expect(paymentChoices({ price: '10', currency: 'EUR' }, [cash])[0]).toMatchObject({
      currency: 'EUR',
      unit_price: '10.00',
    });
  });
  it('does not accept injected child IDs or unsupported image schemes', () => {
    expect(() =>
      normalizeMethod(
        { ...insurance, options: [{ ...insurance.options[0], id: cash.id }] },
        insurance,
      ),
    ).toThrow();
    expect(() => normalizeMethod({ ...cash, image_url: 'javascript:alert(1)' }, cash)).toThrow();
  });
});
