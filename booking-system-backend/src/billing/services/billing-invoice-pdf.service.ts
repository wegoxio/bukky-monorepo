import { Injectable } from '@nestjs/common';

type PdfInvoice = {
  invoice: Record<string, unknown>;
  items: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
};

@Injectable()
export class BillingInvoicePdfService {
  generate(data: PdfInvoice): Buffer {
    const invoice = data.invoice;
    const currency = this.text(invoice.currency, 'USD');
    const money = (minor: unknown) => `${currency} ${(this.number(minor) / 100).toFixed(2)}`;
    const paid = data.payments.reduce((sum, payment) => sum + this.number(payment.amount_minor), 0);
    const lines = [
      ['WEGOX', 42, 790, 24],
      ['BUKKY / DOCUMENTO COMERCIAL INTERNO', 42, 760, 11],
      [`FACTURA ${this.text(invoice.number)}`, 350, 790, 14],
      [`Estado: ${this.text(invoice.status)}`, 350, 768, 10],
      ['EMITIDO POR', 42, 712, 10],
      ['Wegox', 42, 694, 14],
      ['Producto: Bukky', 42, 676, 10],
      ['FACTURAR A', 330, 712, 10],
      [this.text(invoice.legal_name) || this.text(invoice.tenant_name), 330, 694, 13],
      [this.text(invoice.billing_email) || this.text(invoice.public_email), 330, 676, 9],
      [this.text(invoice.tax_id) ? `RIF / ID: ${this.text(invoice.tax_id)}` : '', 330, 660, 9],
      [`Emision: ${this.date(invoice.created_at)}`, 42, 624, 10],
      [`Vencimiento: ${this.date(invoice.due_at)}`, 220, 624, 10],
      ['DESCRIPCION', 42, 582, 10],
      ['IMPORTE', 470, 582, 10],
      ...data.items.flatMap((item, index) => [
        [this.text(item.description), 42, 554 - index * 24, 10] as [string, number, number, number],
        [money(item.amount_minor), 470, 554 - index * 24, 10] as [string, number, number, number],
      ]),
      [`Subtotal: ${money(invoice.subtotal_minor)}`, 360, 390, 10],
      [`Descuento: -${money(invoice.discount_minor)}`, 360, 370, 10],
      [`Total: ${money(invoice.total_minor)}`, 360, 346, 14],
      [`Pagado: ${money(paid)}`, 360, 322, 10],
      [`Saldo: ${money(Math.max(0, this.number(invoice.total_minor) - paid))}`, 360, 302, 10],
      ['PAGOS REGISTRADOS', 42, 270, 10],
      ...data.payments.flatMap((payment, index) => [
        [
          `${this.date(payment.paid_at)} | ${this.text(payment.method, 'OTRO')} | ${this.text(payment.provider_reference)} | ${money(payment.amount_minor)}`,
          42,
          246 - index * 18,
          9,
        ] as [string, number, number, number],
      ]),
      ['Documento interno no fiscal. No constituye comprobante tributario.', 42, 72, 9],
      ['WEGOX', 155, 360, 96, 0.07],
    ] as Array<[string, number, number, number, number?]>;

    const stream = lines
      .filter(([text]) => text)
      .map(
        ([text, x, y, size, opacity]) =>
          `${opacity ? '/GS1 gs\n' : ''}BT /F1 ${size} Tf ${x} ${y} Td (${this.escape(text)}) Tj ET`,
      )
      .join('\n');
    return this.buildPdf(stream);
  }

  private date(value: unknown): string {
    const date = new Date(this.text(value));
    return Number.isNaN(date.getTime())
      ? '-'
      : date.toLocaleDateString('es-VE', { timeZone: 'America/Caracas' });
  }

  private text(value: unknown, fallback = ''): string {
    return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
  }

  private number(value: unknown): number {
    return typeof value === 'number' ? value : typeof value === 'string' ? Number(value) || 0 : 0;
  }

  private escape(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, '')
      .replace(/([\\()])/g, '\\$1');
  }

  private buildPdf(content: string): Buffer {
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> /ExtGState << /GS1 6 0 R >> >> /Contents 4 0 R >>',
      `<< /Length ${Buffer.byteLength(content, 'ascii')} >>\nstream\n${content}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Type /ExtGState /ca 0.07 /CA 0.07 >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((object, index) => {
      offsets.push(Buffer.byteLength(pdf, 'ascii'));
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xref = Buffer.byteLength(pdf, 'ascii');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let index = 1; index <= objects.length; index += 1)
      pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(pdf, 'ascii');
  }
}
