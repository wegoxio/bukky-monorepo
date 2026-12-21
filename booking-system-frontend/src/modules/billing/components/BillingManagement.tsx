'use client';
import TimezoneSelect from '@/modules/ui/TimezoneSelect';

import { useAuth } from '@/context/AuthContext';
import type { BillingContext, BillingPlan } from '@/types/billing.types';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Check,
  CreditCard,
  FileText,
  Gauge,
  History,
  ReceiptText,
  Sparkles,
  WalletCards,
  X,
} from 'lucide-react';
import Link from 'next/link';
import EmptyState from '@/modules/ui/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { billingService } from '../services/billing.service';

const metricLabels: Record<string, string> = {
  active_admins: 'Administradores',
  active_employees: 'Profesionales',
  active_services: 'Servicios',
  monthly_bookings: 'Citas del periodo',
  locations: 'Sucursales',
};

type SubscriptionAction =
  'CREATE_RENEWAL_INVOICE' | 'EXTEND' | 'CANCEL_AT_PERIOD_END' | 'CANCEL_NOW';

const subscriptionActions: Record<
  SubscriptionAction,
  { title: string; description: string; confirm: string; danger?: boolean }
> = {
  CREATE_RENEWAL_INVOICE: {
    title: 'Generar factura de renovación',
    description: 'Se creará una factura pendiente para renovar el mismo plan y periodo.',
    confirm: 'Generar factura',
  },
  EXTEND: {
    title: 'Extender periodo contratado',
    description: 'Amplía manualmente la vigencia sin registrar un cobro adicional.',
    confirm: 'Aplicar extensión',
  },
  CANCEL_AT_PERIOD_END: {
    title: 'Cancelar al vencimiento',
    description: 'El negocio conservará el acceso hasta finalizar el periodo actual.',
    confirm: 'Programar cancelación',
  },
  CANCEL_NOW: {
    title: 'Cancelar suscripción ahora',
    description: 'El acceso contratado se interrumpirá inmediatamente. Esta acción queda auditada.',
    confirm: 'Cancelar suscripción',
    danger: true,
  },
};

export default function BillingManagement({ tenantId }: { tenantId?: string }) {
  const { token, user } = useAuth();
  const [data, setData] = useState<BillingContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [interval, setInterval] = useState<'MONTH' | 'YEAR'>('MONTH');
  const [busy, setBusy] = useState('');
  const [upgradePlan, setUpgradePlan] = useState<BillingPlan | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [couponCode, setCouponCode] = useState('');
  const [subscriptionAction, setSubscriptionAction] = useState<SubscriptionAction | null>(null);
  const [subscriptionReason, setSubscriptionReason] = useState('');
  const [extensionDays, setExtensionDays] = useState('30');
  const [planAssignment, setPlanAssignment] = useState<{
    plan: BillingPlan;
    effective: 'IMMEDIATE';
  } | null>(null);
  const [assignmentReason, setAssignmentReason] = useState('');
  const [billingProfile, setBillingProfile] = useState({
    legal_name: '',
    billing_email: '',
    tax_id: '',
    country_code: 'VE',
    timezone: 'America/Caracas',
  });

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      setData(
        tenantId
          ? await billingService.getTenant(tenantId, token)
          : await billingService.getMine(token),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar facturación.');
    } finally {
      setLoading(false);
    }
  }, [tenantId, token]);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (!data?.account) return;
    setBillingProfile({
      legal_name: data.account.legal_name ?? '',
      billing_email: data.account.billing_email ?? '',
      tax_id: data.account.tax_id ?? '',
      country_code: data.account.country_code || 'VE',
      timezone: data.account.timezone || 'America/Caracas',
    });
  }, [data?.account]);

  async function choose(plan: BillingPlan) {
    if (!token) return;
    const price = plan.prices.find((item) => item.interval === interval);
    if (!price) return;
    setBusy(plan.id);
    try {
      if (user?.role === 'TENANT_ADMIN') {
        await billingService.requestPlanChange(price.id, interval, token);
        toast.success('Solicitud enviada a Bukky. Te contactaremos para coordinar el cambio.');
      } else {
        await billingService.selectPlan(price.id, interval, token, tenantId);
        toast.success('Documento creado. El plan se activará cuando se confirme el pago.');
      }
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo solicitar el plan.');
    } finally {
      setBusy('');
    }
  }

  async function confirmPayment(invoiceId: string) {
    if (!token || !tenantId) return;
    const reference = window.prompt('Referencia bancaria o identificador único:')?.trim();
    if (!reference) return;
    const invoice = data?.invoices.find((item) => item.id === invoiceId);
    if (!invoice) return;
    const paid =
      data?.payments
        .filter((item) => item.invoice_id === invoiceId)
        .reduce((sum, item) => sum + item.amount_minor, 0) ?? 0;
    const remaining = invoice.total_minor - paid;
    const amount = Number(
      window.prompt('Monto a registrar (USD):', (remaining / 100).toFixed(2))?.trim(),
    );
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Indica un monto válido.');
    setBusy(invoiceId);
    try {
      await billingService.recordManualPayment(
        tenantId,
        invoiceId,
        reference,
        token,
        Math.round(amount * 100),
        'BANK_TRANSFER',
        new Date().toISOString(),
      );
      toast.success(
        Math.round(amount * 100) === remaining
          ? 'Pago completado y plan activado.'
          : 'Abono registrado correctamente.',
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo registrar el pago.');
    } finally {
      setBusy('');
    }
  }

  async function completeManualUpgrade() {
    if (!token || !tenantId || !upgradePlan) return;
    const price = upgradePlan.prices.find((item) => item.interval === interval);
    if (!price || !paymentReference.trim()) {
      toast.error('Indica una referencia de pago válida.');
      return;
    }
    setBusy(`upgrade-${upgradePlan.id}`);
    try {
      await billingService.manualUpgrade(
        tenantId,
        {
          plan_price_id: price.id,
          interval,
          coupon_code: couponCode.trim() || undefined,
          payment: {
            reference: paymentReference.trim(),
            amount_minor: price.amount_minor,
            method: paymentMethod,
            paid_at: new Date(`${paymentDate}T12:00:00.000Z`).toISOString(),
            note: paymentNote.trim() || undefined,
          },
        },
        token,
      );
      toast.success(`Upgrade a ${upgradePlan.name} aplicado y pago registrado.`);
      setUpgradePlan(null);
      setPaymentReference('');
      setPaymentNote('');
      setCouponCode('');
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'No se pudo completar el upgrade con pago manual.',
      );
      await load();
    } finally {
      setBusy('');
    }
  }

  async function downloadPdf(invoiceId: string, number: string) {
    if (!token) return;
    setBusy(`pdf-${invoiceId}`);
    try {
      const blob = await billingService.downloadInvoicePdf(invoiceId, token);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${number}.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo descargar el PDF.');
    } finally {
      setBusy('');
    }
  }

  async function saveBillingProfile() {
    if (!token || !tenantId) return;
    setBusy('billing-profile');
    try {
      await billingService.updateAccount(tenantId, billingProfile, token);
      toast.success('Datos comerciales actualizados. Se usarán en las próximas facturas.');
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la cuenta.');
    } finally {
      setBusy('');
    }
  }

  async function assignDirectly() {
    if (!token || !tenantId || !planAssignment) return;
    const reason = assignmentReason.trim();
    if (!reason) {
      toast.error('Indica el motivo para conservar la trazabilidad.');
      return;
    }
    const { plan, effective } = planAssignment;
    setBusy(`assign-${plan.id}`);
    try {
      await billingService.assignPlan(tenantId, plan.id, interval, token, reason, effective);
      toast.success(`${plan.name} asignado correctamente.`);
      setPlanAssignment(null);
      setAssignmentReason('');
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo asignar el plan.');
    } finally {
      setBusy('');
    }
  }

  async function manage() {
    if (!token || !tenantId || !subscriptionAction) return;
    const reason = subscriptionReason.trim();
    if (!reason) return toast.error('Indica el motivo administrativo.');
    const days = subscriptionAction === 'EXTEND' ? Number(extensionDays) : undefined;
    if (subscriptionAction === 'EXTEND' && (!Number.isInteger(days) || Number(days) < 1))
      return toast.error('Indica una cantidad de días válida.');
    const action = subscriptionAction;
    setBusy(action);
    try {
      await billingService.manageSubscription(tenantId, { action, reason, days }, token);
      toast.success('Suscripción actualizada.');
      setSubscriptionAction(null);
      setSubscriptionReason('');
      setExtensionDays('30');
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la suscripción.');
    } finally {
      setBusy('');
    }
  }

  if (loading)
    return <div className="rounded-3xl border border-border bg-surface p-8">Cargando…</div>;
  if (!data)
    return (
      <div className="rounded-3xl border border-border-danger bg-surface-danger p-6 text-danger">
        No se encontró la cuenta de facturación.
      </div>
    );

  const subscription = data.subscription;
  return (
    <section data-tour="billing-workspace" className="space-y-6">
      <header className="overflow-hidden rounded-[28px] border border-card-border bg-gradient-to-br from-surface-warm to-surface-soft">
        {tenantId && user?.role === 'SUPER_ADMIN' && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft bg-surface/55 px-6 py-3">
            <Link
              href={`/tenants/${tenantId}`}
              className="inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-fg"
            >
              <ArrowLeft className="h-4 w-4" /> Volver a la ficha del negocio
            </Link>
            <span className="rounded-full border border-accent/20 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
              Cuenta seleccionada
            </span>
          </div>
        )}
        <div className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.2em] text-accent">
                {tenantId && user?.role === 'SUPER_ADMIN'
                  ? 'Expediente comercial'
                  : 'Facturación Bukky'}
              </p>
              <div className="mt-2 flex items-center gap-3">
                {tenantId && user?.role === 'SUPER_ADMIN' && (
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent text-accent-text">
                    <Building2 className="h-5 w-5" />
                  </span>
                )}
                <h1 className="text-3xl font-semibold">
                  {tenantId && user?.role === 'SUPER_ADMIN' ? data.tenant.name : 'Plan y consumo'}
                </h1>
              </div>
              <p className="mt-2 text-sm text-muted">
                {tenantId && user?.role === 'SUPER_ADMIN'
                  ? `Suscripción, facturas y pagos de ${data.tenant.name}.`
                  : 'Los ingresos de las citas están separados de esta suscripción.'}
              </p>
            </div>
            <div className="rounded-2xl bg-surface px-5 py-3">
              <p className="text-xs text-muted">Plan actual</p>
              <p className="font-semibold">
                {subscription?.plan?.name ?? 'Sin plan'} ·{' '}
                {subscription?.status ?? data.account.status}
              </p>
            </div>
          </div>
        </div>
      </header>

      {subscription && data.usage && (
        <section className="overflow-hidden rounded-[28px] border border-border bg-surface shadow-theme-row">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-soft px-6 py-5">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent">
                <Gauge className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-semibold">Uso del periodo</h2>
                <p className="mt-0.5 text-sm text-muted">Consumo incluido en tu plan actual</p>
                <p className="mt-1 text-xs text-muted">
                  En modalidad Individual se admite un único profesional activo, aunque el plan
                  incluya más. Para aprovechar esos cupos, convierte el negocio a Equipo; cambiar la
                  modalidad no cambia el precio ni renueva la suscripción.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface-soft px-4 py-2.5 text-sm">
              <CalendarDays className="h-4 w-4 text-accent" />
              <span className="text-muted">Renueva</span>
              <strong>
                {new Date(subscription.current_period_end).toLocaleDateString('es-ES')}
              </strong>
            </div>
          </div>
          <div className="grid gap-px bg-border-soft sm:grid-cols-2 xl:grid-cols-5">
            {Object.entries(data.usage).map(([key, used]) => {
              const limit =
                subscription.limits_snapshot[key as keyof typeof subscription.limits_snapshot];
              const percentage = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
              return (
                <div key={key} className="bg-surface px-5 py-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-sm font-medium text-muted">{metricLabels[key]}</span>
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                      {percentage}%
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <strong>
                      <span className="text-2xl">{used}</span>
                    </strong>
                    <span className="text-sm text-muted">de {limit >= 9999 ? '∞' : limit}</span>
                  </div>
                  <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-border">
                    <div
                      className={`h-full rounded-full transition-all ${percentage >= 100 ? 'bg-danger' : percentage >= 80 ? 'bg-warning' : 'bg-accent'}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {user?.role === 'SUPER_ADMIN' && tenantId && (
        <section className="rounded-3xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Identidad de facturación</h2>
              <p className="mt-1 text-sm text-muted">
                Datos comerciales que Wegox imprimirá en los documentos internos de Bukky.
              </p>
            </div>
            <button
              type="button"
              disabled={busy === 'billing-profile'}
              onClick={() => void saveBillingProfile()}
              className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-text disabled:opacity-50"
            >
              {busy === 'billing-profile' ? 'Guardando…' : 'Guardar datos'}
            </button>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <label className="text-sm font-semibold">
              Razón social
              <input
                value={billingProfile.legal_name}
                onChange={(e) =>
                  setBillingProfile({ ...billingProfile, legal_name: e.target.value })
                }
                className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3 font-normal outline-none focus:border-accent"
              />
            </label>
            <label className="text-sm font-semibold">
              Correo de cobro
              <input
                type="email"
                value={billingProfile.billing_email}
                onChange={(e) =>
                  setBillingProfile({ ...billingProfile, billing_email: e.target.value })
                }
                className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3 font-normal outline-none focus:border-accent"
              />
            </label>
            <label className="text-sm font-semibold">
              RIF / ID fiscal
              <input
                value={billingProfile.tax_id}
                onChange={(e) => setBillingProfile({ ...billingProfile, tax_id: e.target.value })}
                className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3 font-normal outline-none focus:border-accent"
              />
            </label>
            <label className="text-sm font-semibold">
              País
              <input
                maxLength={2}
                value={billingProfile.country_code}
                onChange={(e) =>
                  setBillingProfile({
                    ...billingProfile,
                    country_code: e.target.value.toUpperCase(),
                  })
                }
                className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3 font-normal uppercase outline-none focus:border-accent"
              />
            </label>
            <label className="text-sm font-semibold">
              Zona horaria
              <TimezoneSelect
                value={billingProfile.timezone}
                onChange={(timezone) => setBillingProfile({ ...billingProfile, timezone })}
              />
            </label>
          </div>
        </section>
      )}

      {user?.role === 'SUPER_ADMIN' && tenantId && subscription && (
        <section className="overflow-hidden rounded-3xl border border-border bg-surface shadow-theme-row">
          <div className="border-b border-border-soft px-6 py-5">
            <h2 className="text-lg font-semibold">Acciones sobre la suscripción</h2>
            <p className="mt-1 text-sm text-muted">
              Cada operación requiere un motivo y quedará registrada en el historial comercial.
            </p>
          </div>
          <div className="grid gap-px bg-border-soft sm:grid-cols-2 xl:grid-cols-4">
            <button
              type="button"
              onClick={() => setSubscriptionAction('CREATE_RENEWAL_INVOICE')}
              className="bg-surface px-5 py-5 text-left transition hover:bg-accent-soft/40"
            >
              <strong className="block">Generar renovación</strong>
              <span className="mt-1 block text-xs text-muted">
                Crear el próximo documento de cobro.
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubscriptionAction('EXTEND')}
              className="bg-surface px-5 py-5 text-left transition hover:bg-accent-soft/40"
            >
              Extender periodo
              <span className="mt-1 block text-xs text-muted">
                Añadir días por cortesía o acuerdo.
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubscriptionAction('CANCEL_AT_PERIOD_END')}
              className="bg-surface px-5 py-5 text-left transition hover:bg-accent-soft/40"
            >
              <strong className="block">Cancelar al vencimiento</strong>
              <span className="mt-1 block text-xs text-muted">
                Mantener acceso hasta el fin del periodo.
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubscriptionAction('CANCEL_NOW')}
              className="bg-surface px-5 py-5 text-left text-danger transition hover:bg-surface-danger"
            >
              <strong className="block">Cancelar ahora</strong>
              <span className="mt-1 block text-xs text-muted">
                Interrumpir la suscripción inmediatamente.
              </span>
            </button>
          </div>
        </section>
      )}

      <section className="rounded-[28px] border border-border bg-surface p-5 shadow-theme-row md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-soft pb-5">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-accent" />
              <h2 className="text-xl font-semibold">
                {tenantId && user?.role === 'SUPER_ADMIN'
                  ? `Cambiar el plan de ${data.tenant.name}`
                  : 'Encuentra el plan ideal'}
              </h2>
            </div>
            <p className="mt-1 text-sm text-muted">
              {user?.role === 'TENANT_ADMIN'
                ? 'Solicita el cambio y el equipo de Bukky te contactará para coordinarlo.'
                : `Estas acciones afectan únicamente a ${data.tenant.name}.`}
            </p>
          </div>
          <div className="flex rounded-2xl border border-border bg-surface-soft p-1.5">
            <button
              onClick={() => setInterval('MONTH')}
              className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${interval === 'MONTH' ? 'bg-surface text-accent shadow-sm' : 'text-muted'}`}
            >
              Mensual
            </button>
            <button
              onClick={() => setInterval('YEAR')}
              className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${interval === 'YEAR' ? 'bg-surface text-accent shadow-sm' : 'text-muted'}`}
            >
              Anual · 2 meses gratis
            </button>
          </div>
        </div>
        <div className="mt-6 grid gap-5 lg:grid-cols-3">
          {data.plans
            .filter((plan) => plan.is_public)
            .map((plan) => {
              const price = plan.prices.find((item) => item.interval === interval);
              const isTrial = plan.code === 'TRIAL_90';
              const isCurrent = subscription?.plan?.id === plan.id;
              const isUpgrade = !subscription || plan.sort_order > subscription.plan.sort_order;
              const isRecommended = plan.code === 'ESSENTIAL' && !isCurrent;
              const commercialLabel: Record<string, string> = {
                ESSENTIAL: 'Plan principal',
                GROWTH: 'Para crecer',
                PRO: 'Máxima capacidad',
              };
              return (
                <article
                  key={plan.id}
                  className={`relative flex min-h-[420px] flex-col overflow-hidden rounded-3xl border p-6 transition ${isCurrent ? 'border-accent bg-accent-soft/30' : isRecommended ? 'border-accent shadow-theme-button' : 'border-border bg-surface-soft/40'}`}
                >
                  <div className="mb-5 flex min-h-6 items-center justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-[.18em] text-muted">
                      {commercialLabel[plan.code] ?? 'Plan Bukky'}
                    </span>
                    <div className="flex flex-wrap justify-end gap-2">
                      {plan.limits.locations > 1 && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
                          <Building2 className="h-3.5 w-3.5" />
                          Multisucursal
                        </span>
                      )}
                      {isCurrent ? (
                        <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-text">
                          Plan actual
                        </span>
                      ) : isRecommended ? (
                        <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                          Recomendado
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <h3 className="text-2xl font-semibold">{plan.name}</h3>
                  <p className="mt-2 min-h-10 text-sm text-muted">{plan.description}</p>
                  <p className="mt-6 text-4xl font-semibold tracking-tight">
                    {isTrial ? 'Gratis' : `$${((price?.amount_minor ?? 0) / 100).toFixed(0)}`}{' '}
                    <span className="text-sm font-medium tracking-normal text-muted">
                      USD/{interval === 'YEAR' ? 'año' : 'mes'}
                    </span>
                  </p>
                  <div className="my-6 h-px bg-border-soft" />
                  <p className="text-xs font-semibold uppercase tracking-[.15em] text-muted">
                    Incluye
                  </p>
                  <ul className="mt-4 flex-1 space-y-3 text-sm">
                    <li className="flex gap-2">
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success/10">
                        <Check className="h-3.5 w-3.5 text-success" />
                      </span>
                      {plan.limits.active_employees} profesionales
                    </li>
                    <li className="flex gap-2">
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success/10">
                        <Check className="h-3.5 w-3.5 text-success" />
                      </span>
                      {plan.limits.monthly_bookings} citas por periodo
                    </li>
                    <li className="flex gap-2">
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success/10">
                        <Check className="h-3.5 w-3.5 text-success" />
                      </span>
                      {plan.limits.active_admins} administradores
                    </li>
                    <li className="flex gap-2">
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success/10">
                        <Check className="h-3.5 w-3.5 text-success" />
                      </span>
                      {plan.limits.active_services >= 9999
                        ? 'Servicios ilimitados'
                        : `${plan.limits.active_services} servicios`}
                    </li>
                    <li className="flex gap-2 font-medium">
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success/10">
                        <Building2 className="h-3.5 w-3.5 text-success" />
                      </span>
                      {plan.limits.locations === 1
                        ? '1 sucursal'
                        : `${plan.limits.locations} sucursales · Multisucursal`}
                    </li>
                  </ul>
                  <button
                    disabled={!price || busy === plan.id || isCurrent}
                    onClick={() =>
                      user?.role === 'SUPER_ADMIN' && tenantId
                        ? setUpgradePlan(plan)
                        : void choose(plan)
                    }
                    className={`mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${isCurrent ? 'border border-accent bg-transparent text-accent' : 'bg-accent text-accent-text shadow-theme-button hover:-translate-y-0.5'}`}
                  >
                    {busy === plan.id
                      ? 'Procesando…'
                      : isCurrent
                        ? 'Plan actual'
                        : isTrial
                          ? 'Sólo asignación manual'
                          : user?.role === 'TENANT_ADMIN'
                            ? isUpgrade
                              ? 'Solicitar upgrade'
                              : 'Solicitar cambio'
                            : !subscription
                              ? 'Procesar alta'
                              : isUpgrade
                                ? 'Procesar upgrade'
                                : 'Procesar cambio'}
                    {!isCurrent && !isTrial && busy !== plan.id && (
                      <ArrowUpRight className="h-4 w-4" />
                    )}
                  </button>
                  {user?.role === 'SUPER_ADMIN' && tenantId && !isCurrent && (
                    <>
                      <button
                        disabled={busy === `assign-${plan.id}`}
                        onClick={() => setPlanAssignment({ plan, effective: 'IMMEDIATE' })}
                        className="mt-2 w-full rounded-xl border border-accent px-4 py-3 font-semibold text-accent disabled:opacity-50"
                      >
                        {busy === `assign-${plan.id}` ? 'Asignando…' : 'Asignar directamente'}
                      </button>
                    </>
                  )}
                </article>
              );
            })}
        </div>
      </section>

      <section className="rounded-3xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <ReceiptText className="h-5 w-5 text-accent" />
          <h2 className="text-lg font-semibold">Facturas</h2>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-muted">
                <th className="py-2">Número</th>
                <th>Vencimiento</th>
                <th>Total</th>
                <th>Estado</th>
                <th>Documento</th>
                {user?.role === 'SUPER_ADMIN' && <th>Acción</th>}
              </tr>
            </thead>
            <tbody>
              {data.invoices.map((invoice) => (
                <tr key={invoice.id} className="border-t border-border-soft">
                  <td className="py-3 font-medium">{invoice.number}</td>
                  <td>{new Date(invoice.due_at).toLocaleDateString('es-ES')}</td>
                  <td>
                    {(invoice.total_minor / 100).toFixed(2)} {invoice.currency}
                  </td>
                  <td>{invoice.status}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/billing/invoices/${invoice.id}`}
                        className="font-semibold text-accent hover:underline"
                      >
                        Ver
                      </Link>
                      <button
                        type="button"
                        disabled={busy === `pdf-${invoice.id}`}
                        onClick={() => void downloadPdf(invoice.id, invoice.number)}
                        className="font-semibold text-accent hover:underline disabled:opacity-50"
                      >
                        {busy === `pdf-${invoice.id}` ? 'Generando…' : 'Descargar PDF'}
                      </button>
                    </div>
                  </td>
                  {user?.role === 'SUPER_ADMIN' && (
                    <td>
                      {['OPEN', 'PARTIALLY_PAID'].includes(invoice.status) && (
                        <button
                          disabled={busy === invoice.id}
                          onClick={() => void confirmPayment(invoice.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-text"
                        >
                          <CreditCard className="h-4 w-4" />
                          Registrar pago
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {data.invoices.length === 0 && (
            <EmptyState
              className="mt-3"
              compact
              icon={FileText}
              title="Aún no hay documentos"
              description="Los documentos internos de cobro y sus pagos aparecerán aquí cuando se procese una solicitud de plan."
            />
          )}
        </div>
      </section>

      {(data.payments.length > 0 || data.events.length > 0) && (
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-theme-row">
            <div className="flex items-center justify-between border-b border-border-soft px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent">
                  <WalletCards className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-semibold">Pagos registrados</h2>
                  <p className="text-xs text-muted">Movimientos conciliados manualmente</p>
                </div>
              </div>
              <span className="rounded-full bg-surface-soft px-3 py-1 text-xs font-semibold">
                {data.payments.length}
              </span>
            </div>
            <div className="space-y-2 p-4">
              {data.payments.map((payment) => (
                <div
                  key={payment.id}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-border-soft bg-surface-soft/50 p-4 text-sm"
                >
                  <div>
                    <strong>{payment.provider_reference}</strong>
                    <p className="mt-1 text-xs text-muted">
                      {payment.method.replaceAll('_', ' ')} ·{' '}
                      {payment.paid_at
                        ? new Date(payment.paid_at).toLocaleString('es-VE')
                        : 'Pendiente'}
                    </p>
                  </div>
                  <strong>
                    {(payment.amount_minor / 100).toFixed(2)} {payment.currency}
                  </strong>
                </div>
              ))}
            </div>
          </div>
          <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-theme-row">
            <div className="flex items-center justify-between border-b border-border-soft px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent">
                  <History className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-semibold">Historial comercial</h2>
                  <p className="text-xs text-muted">Trazabilidad de cambios y documentos</p>
                </div>
              </div>
              <span className="rounded-full bg-surface-soft px-3 py-1 text-xs font-semibold">
                {data.events.length}
              </span>
            </div>
            <ol className="space-y-2 p-4">
              {data.events.map((event) => (
                <li
                  key={event.id}
                  className="rounded-2xl border border-border-soft bg-surface-soft/40 p-4 text-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <strong>{event.message}</strong>
                    <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent">
                      {event.type.replaceAll('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {new Date(event.created_at).toLocaleString('es-VE')}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {planAssignment && tenantId && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="assignment-title"
            onSubmit={(event) => {
              event.preventDefault();
              void assignDirectly();
            }}
            className="w-full max-w-lg overflow-hidden rounded-[28px] border border-border bg-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border-soft bg-gradient-to-br from-surface-warm to-surface-soft px-6 py-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">
                  Asignación administrativa
                </p>
                <h2 id="assignment-title" className="mt-1 text-2xl font-semibold">
                  {planAssignment.plan.name} para {data.tenant.name}
                </h2>
                <p className="mt-2 text-sm text-muted">
                  {subscription
                    ? 'Sustituirá la suscripción actual inmediatamente, sin generar un pago.'
                    : 'Creará una suscripción activa inmediatamente, sin generar un pago.'}
                </p>
              </div>
              <button
                type="button"
                disabled={busy === `assign-${planAssignment.plan.id}`}
                onClick={() => setPlanAssignment(null)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-surface"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-6 py-6">
              <label className="block">
                <span className="text-sm font-semibold">Motivo de la asignación</span>
                <span className="ml-1 text-danger">*</span>
                <textarea
                  required
                  maxLength={500}
                  rows={4}
                  value={assignmentReason}
                  onChange={(event) => setAssignmentReason(event.target.value)}
                  placeholder="Ej. Cortesía comercial autorizada por…"
                  className="mt-2 w-full resize-none rounded-xl border border-border bg-surface px-4 py-3 outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/10"
                />
                <span className="mt-1 block text-right text-xs text-muted">
                  {assignmentReason.length}/500
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-3 border-t border-border-soft bg-surface-soft/50 px-6 py-4">
              <button
                type="button"
                disabled={busy === `assign-${planAssignment.plan.id}`}
                onClick={() => setPlanAssignment(null)}
                className="rounded-xl border border-border px-5 py-3 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!assignmentReason.trim() || busy === `assign-${planAssignment.plan.id}`}
                className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-text disabled:opacity-50"
              >
                {busy === `assign-${planAssignment.plan.id}` ? 'Asignando…' : 'Asignar ahora'}
              </button>
            </div>
          </form>
        </div>
      )}

      {subscriptionAction && tenantId && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="subscription-action-title"
            onSubmit={(event) => {
              event.preventDefault();
              void manage();
            }}
            className="w-full max-w-lg overflow-hidden rounded-[28px] border border-border bg-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border-soft bg-gradient-to-br from-surface-warm to-surface-soft px-6 py-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">
                  {data.tenant.name}
                </p>
                <h2 id="subscription-action-title" className="mt-1 text-2xl font-semibold">
                  {subscriptionActions[subscriptionAction].title}
                </h2>
                <p className="mt-2 text-sm text-muted">
                  {subscriptionActions[subscriptionAction].description}
                </p>
              </div>
              <button
                type="button"
                disabled={busy === subscriptionAction}
                onClick={() => setSubscriptionAction(null)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-surface"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-5 px-6 py-6">
              {subscriptionAction === 'EXTEND' && (
                <label className="block">
                  <span className="text-sm font-semibold">Días adicionales</span>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    required
                    value={extensionDays}
                    onChange={(event) => setExtensionDays(event.target.value)}
                    className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-4 outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/10"
                  />
                </label>
              )}
              <label className="block">
                <span className="text-sm font-semibold">Motivo administrativo</span>
                <span className="ml-1 text-danger">*</span>
                <textarea
                  required
                  maxLength={500}
                  rows={4}
                  value={subscriptionReason}
                  onChange={(event) => setSubscriptionReason(event.target.value)}
                  placeholder="Ej. Acuerdo comercial aprobado el 27/11/2026"
                  className="mt-2 w-full resize-none rounded-xl border border-border bg-surface px-4 py-3 outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/10"
                />
                <span className="mt-1 block text-right text-xs text-muted">
                  {subscriptionReason.length}/500
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-3 border-t border-border-soft bg-surface-soft/50 px-6 py-4">
              <button
                type="button"
                disabled={busy === subscriptionAction}
                onClick={() => setSubscriptionAction(null)}
                className="rounded-xl border border-border px-5 py-3 text-sm font-semibold"
              >
                Volver
              </button>
              <button
                type="submit"
                disabled={!subscriptionReason.trim() || busy === subscriptionAction}
                className={`rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-50 ${
                  subscriptionActions[subscriptionAction].danger
                    ? 'bg-danger text-white'
                    : 'bg-accent text-accent-text'
                }`}
              >
                {busy === subscriptionAction
                  ? 'Procesando…'
                  : subscriptionActions[subscriptionAction].confirm}
              </button>
            </div>
          </form>
        </div>
      )}

      {upgradePlan && tenantId && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-upgrade-title"
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-border bg-surface shadow-2xl"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border-soft bg-gradient-to-br from-surface-warm to-surface-soft px-6 py-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">
                  Gestión administrativa
                </p>
                <h2 id="manual-upgrade-title" className="mt-1 text-2xl font-semibold">
                  Confirmar upgrade y pago
                </h2>
                <p className="mt-1 text-sm text-muted">
                  Se generará el documento, se registrará el pago y el plan quedará activo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpgradePlan(null)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-surface"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
              <div className="grid gap-3 rounded-2xl border border-border bg-surface-soft p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted">Cambio</p>
                  <p className="mt-1 font-semibold">
                    {subscription?.plan?.name ?? 'Sin plan'} → {upgradePlan.name}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted">Importe</p>
                  <p className="mt-1 text-xl font-semibold">
                    $
                    {(
                      (upgradePlan.prices.find((item) => item.interval === interval)
                        ?.amount_minor ?? 0) / 100
                    ).toFixed(2)}{' '}
                    USD
                  </p>
                  <p className="text-xs text-muted">
                    {interval === 'YEAR' ? 'Facturación anual' : 'Facturación mensual'}
                  </p>
                </div>
              </div>

              <label className="block">
                <span className="text-sm font-semibold">Referencia del pago</span>
                <span className="ml-1 text-danger">*</span>
                <input
                  autoFocus
                  value={paymentReference}
                  onChange={(event) => setPaymentReference(event.target.value)}
                  placeholder="Transferencia, depósito o referencia bancaria"
                  maxLength={120}
                  className="mt-2 h-12 w-full rounded-2xl border border-border bg-surface px-4 outline-none transition focus:border-accent"
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold">Nota interna</span>
                <textarea
                  value={paymentNote}
                  onChange={(event) => setPaymentNote(event.target.value)}
                  placeholder="Acuerdo comercial, banco receptor u observaciones"
                  maxLength={500}
                  rows={3}
                  className="mt-2 w-full resize-none rounded-2xl border border-border bg-surface p-4 outline-none transition focus:border-accent"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-sm font-semibold">Método de pago</span>
                  <select
                    value={paymentMethod}
                    onChange={(event) => setPaymentMethod(event.target.value)}
                    className="mt-2 h-12 w-full rounded-2xl border border-border bg-surface px-4 outline-none focus:border-accent"
                  >
                    <option value="BANK_TRANSFER">Transferencia bancaria</option>
                    <option value="MOBILE_PAYMENT">Pago móvil</option>
                    <option value="ZELLE">Zelle</option>
                    <option value="CASH">Efectivo</option>
                    <option value="CARD_EXTERNAL">Tarjeta externa</option>
                    <option value="OTHER">Otro</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-sm font-semibold">Fecha de pago</span>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(event) => setPaymentDate(event.target.value)}
                    className="mt-2 h-12 w-full rounded-2xl border border-border bg-surface px-4 outline-none focus:border-accent"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-sm font-semibold">Cupón o promoción</span>
                <input
                  value={couponCode}
                  onChange={(event) => setCouponCode(event.target.value.toUpperCase())}
                  placeholder="Opcional"
                  maxLength={40}
                  className="mt-2 h-12 w-full rounded-2xl border border-border bg-surface px-4 uppercase outline-none focus:border-accent"
                />
              </label>

              <div className="rounded-2xl bg-accent-soft p-4 text-sm text-foreground">
                El documento quedará disponible inmediatamente en el historial del negocio y podrá
                descargarse como PDF tanto desde Bukky Admin como desde la cuenta del cliente.
              </div>
            </div>

            <div className="flex shrink-0 flex-col-reverse gap-3 border-t border-border-soft bg-surface px-6 py-5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setUpgradePlan(null)}
                className="rounded-2xl border border-border px-5 py-3 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!paymentReference.trim() || busy === `upgrade-${upgradePlan.id}`}
                onClick={() => void completeManualUpgrade()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-accent px-5 py-3 text-sm font-semibold text-accent-text disabled:opacity-50"
              >
                <CreditCard className="h-4 w-4" />
                {busy === `upgrade-${upgradePlan.id}`
                  ? 'Procesando…'
                  : 'Registrar pago y activar plan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
