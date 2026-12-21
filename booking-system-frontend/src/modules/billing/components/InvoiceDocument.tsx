'use client';

import { useAuth } from '@/context/AuthContext';
import type { BillingInvoiceDocument } from '@/types/billing.types';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { billingService } from '../services/billing.service';

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100);
const date = (value: string) =>
  new Intl.DateTimeFormat('es-VE', { day: '2-digit', month: 'short', year: 'numeric' }).format(
    new Date(value),
  );
const statusLabels: Record<string, string> = {
  OPEN: 'Pendiente',
  PARTIALLY_PAID: 'Pago parcial',
  PAID: 'Pagada',
  VOID: 'Anulada',
  UNCOLLECTIBLE: 'Incobrable',
};

export default function InvoiceDocument() {
  const { token } = useAuth();
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<BillingInvoiceDocument | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token || !params.id) return;
    billingService
      .getInvoiceDocument(params.id, token)
      .then(setData)
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : 'No se pudo cargar el documento.'),
      );
  }, [params.id, token]);

  if (error)
    return (
      <div className="rounded-2xl border border-border-danger bg-surface-danger p-6 text-danger">
        {error}
      </div>
    );
  if (!data)
    return (
      <div className="rounded-2xl border border-border bg-surface p-8">Cargando documento…</div>
    );

  const { invoice } = data;
  const customerAddress = [
    invoice.address_line,
    [invoice.city, invoice.state].filter(Boolean).join(', '),
    [invoice.postal_code, invoice.country].filter(Boolean).join(' '),
  ].filter(Boolean);

  async function downloadPdf() {
    if (!token) return;
    const blob = await billingService.downloadInvoicePdf(params.id, token);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${invoice.number}.pdf`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/billing"
          className="inline-flex items-center gap-2 text-sm font-semibold text-accent"
        >
          <ArrowLeft className="h-4 w-4" /> Volver a facturación
        </Link>
        <div className="flex gap-2">
          <button
            onClick={() => void downloadPdf()}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold"
          >
            <Printer className="h-4 w-4" /> Imprimir
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-text"
          >
            <Download className="h-4 w-4" /> Descargar PDF
          </button>
        </div>
      </div>

      <article className="relative min-h-[1080px] overflow-hidden rounded-[28px] bg-white px-10 py-9 text-slate-900 shadow-xl print:min-h-0 print:rounded-none print:px-0 print:py-0 print:shadow-none sm:px-14 sm:py-12">
        <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden opacity-[0.035]">
          <span className="-rotate-[32deg] select-none text-[150px] font-black tracking-[.12em] text-violet-950">
            WEGOX
          </span>
        </div>
        <div className="relative z-10">
          <header className="flex items-start justify-between gap-8">
            <div>
              <div className="flex items-center gap-3">
                <Image src="/bukky-logo-black.svg" alt="Bukky" width={138} height={44} priority />
                <span className="rounded-full bg-violet-50 px-3 py-1 text-[10px] font-bold uppercase tracking-[.18em] text-violet-700">
                  by Wegox
                </span>
              </div>
              <p className="mt-5 max-w-xs text-xs leading-5 text-slate-500">
                Producto digital operado y emitido comercialmente por Wegox.
              </p>
            </div>
            <div className="text-right">
              <h1 className="text-4xl font-black uppercase tracking-[.12em] text-violet-700">
                Factura
              </h1>
              <p className="mt-2 text-sm font-semibold text-slate-500">{invoice.number}</p>
              <span
                className={`mt-3 inline-flex rounded-full px-3 py-1 text-xs font-bold ${invoice.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}
              >
                {statusLabels[invoice.status] ?? invoice.status}
              </span>
            </div>
          </header>

          <div className="mt-10 h-1.5 w-full rounded-full bg-gradient-to-r from-violet-700 via-fuchsia-500 to-amber-400" />

          <section className="mt-9 grid gap-8 sm:grid-cols-[1.3fr_.7fr]">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.2em] text-violet-700">
                Facturar a
              </p>
              <h2 className="mt-3 text-xl font-bold">
                {invoice.legal_name || invoice.tenant_name}
              </h2>
              {invoice.tax_id && (
                <p className="mt-1 text-sm text-slate-600">ID/RIF: {invoice.tax_id}</p>
              )}
              {customerAddress.map((line) => (
                <p key={line} className="text-sm text-slate-600">
                  {line}
                </p>
              ))}
              <p className="mt-2 text-sm text-slate-600">
                {invoice.billing_email || invoice.public_email || 'Correo no registrado'}
              </p>
              {invoice.phone && <p className="text-sm text-slate-600">{invoice.phone}</p>}
            </div>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-4 text-sm sm:text-right">
              <div>
                <dt className="text-xs uppercase tracking-wider text-slate-400">Emisión</dt>
                <dd className="mt-1 font-semibold">{date(invoice.created_at)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-slate-400">Vencimiento</dt>
                <dd className="mt-1 font-semibold">{date(invoice.due_at)}</dd>
              </div>
              {invoice.paid_at && (
                <div className="col-span-2">
                  <dt className="text-xs uppercase tracking-wider text-slate-400">Fecha de pago</dt>
                  <dd className="mt-1 font-semibold text-emerald-700">{date(invoice.paid_at)}</dd>
                </div>
              )}
            </dl>
          </section>

          <div className="mt-10 overflow-hidden rounded-2xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950 text-white">
                <tr>
                  <th className="px-5 py-4 font-semibold">Descripción</th>
                  <th className="px-3 py-4 text-center font-semibold">Cant.</th>
                  <th className="px-3 py-4 text-right font-semibold">Precio</th>
                  <th className="px-5 py-4 text-right font-semibold">Importe</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id} className="border-t border-slate-100">
                    <td className="px-5 py-5 font-semibold">{item.description}</td>
                    <td className="px-3 py-5 text-center text-slate-600">{item.quantity}</td>
                    <td className="px-3 py-5 text-right text-slate-600">
                      {money(item.unit_amount_minor, invoice.currency)}
                    </td>
                    <td className="px-5 py-5 text-right font-bold">
                      {money(item.amount_minor, invoice.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section className="mt-8 grid gap-8 sm:grid-cols-[1fr_320px]">
            <div>
              {data.payments.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
                  <p className="font-bold">Pago recibido</p>
                  <p className="mt-1 text-emerald-800">
                    Referencia:{' '}
                    {data.payments
                      .map((payment) => `${payment.provider_reference} (${payment.method})`)
                      .join(', ')}
                  </p>
                </div>
              )}
            </div>
            <dl className="space-y-3 rounded-2xl bg-slate-50 p-5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Subtotal</dt>
                <dd className="font-semibold">{money(invoice.subtotal_minor, invoice.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Impuestos</dt>
                <dd className="font-semibold">{money(invoice.tax_minor, invoice.currency)}</dd>
              </div>
              {invoice.discount_minor > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Descuento {invoice.coupon_code ? `(${invoice.coupon_code})` : ''}</dt>
                  <dd className="font-semibold">
                    -{money(invoice.discount_minor, invoice.currency)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-4 text-xl">
                <dt className="font-bold">Total</dt>
                <dd className="font-black text-violet-700">
                  {money(invoice.total_minor, invoice.currency)}
                </dd>
              </div>
            </dl>
          </section>

          <footer className="mt-16 border-t border-slate-200 pt-6">
            <div className="flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="font-bold text-slate-800">Gracias por confiar en Bukky.</p>
                <p className="mt-1 max-w-xl text-[11px] leading-5 text-slate-500">
                  {data.document.disclaimer} Bukky es un producto de Wegox y este documento se emite
                  bajo su identidad comercial.
                </p>
              </div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-violet-700">
                Wegox · Bukky
              </p>
            </div>
          </footer>
        </div>
      </article>
    </section>
  );
}
