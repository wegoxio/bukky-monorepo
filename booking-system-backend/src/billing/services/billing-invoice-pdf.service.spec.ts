import { BillingInvoicePdfService } from './billing-invoice-pdf.service';

describe('BillingInvoicePdfService', () => {
  it('generates a valid immutable invoice representation with totals and payments', () => {
    const buffer = new BillingInvoicePdfService().generate({
      invoice: {
        number: 'BKY-TEST-001',
        status: 'PAID',
        currency: 'USD',
        tenant_name: 'Salón Demo',
        legal_name: 'Demo C.A.',
        billing_email: 'billing@example.com',
        created_at: '2026-11-24',
        due_at: '2026-12-01',
        subtotal_minor: 1900,
        discount_minor: 190,
        total_minor: 1710,
      },
      items: [{ description: 'Plan Crecimiento mensual', amount_minor: 1900 }],
      payments: [
        {
          paid_at: '2026-11-24',
          method: 'BANK_TRANSFER',
          provider_reference: 'REF-001',
          amount_minor: 1710,
        },
      ],
    });
    const pdf = buffer.toString('ascii');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('BKY-TEST-001');
    expect(pdf).toContain('REF-001');
    expect(pdf).toContain('WEGOX');
    expect(pdf.endsWith('%%EOF')).toBe(true);
  });
});
