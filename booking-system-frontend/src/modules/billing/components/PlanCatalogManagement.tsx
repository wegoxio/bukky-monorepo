'use client';

import { useAuth } from '@/context/AuthContext';
import type { BillingLimits, BillingPlan, BillingPlatformOverview } from '@/types/billing.types';
import {
  BadgeDollarSign,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  Layers3,
  Minus,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import { billingService } from '../services/billing.service';

type LimitKey = keyof BillingLimits;
type FeatureKey = 'excel_exports' | 'advanced_reports' | 'full_branding' | 'mfa';
type EditorSection = 'identity' | 'pricing' | 'limits' | 'features';

const limits: Array<{ key: LimitKey; label: string; helper: string; icon: LucideIcon }> = [
  {
    key: 'active_admins',
    label: 'Administradores',
    helper: 'Accesos administrativos activos',
    icon: ShieldCheck,
  },
  {
    key: 'active_employees',
    label: 'Profesionales',
    helper: 'Miembros activos del equipo',
    icon: Users,
  },
  {
    key: 'active_services',
    label: 'Servicios',
    helper: 'Servicios publicados',
    icon: BriefcaseBusiness,
  },
  {
    key: 'monthly_bookings',
    label: 'Citas por periodo',
    helper: 'Reservas públicas y manuales',
    icon: CalendarDays,
  },
  {
    key: 'locations',
    label: 'Sucursales',
    helper: '1 = sede única; 2 o más = plan multisucursal',
    icon: Building2,
  },
];
const features: Array<{ key: FeatureKey; label: string; helper: string }> = [
  {
    key: 'excel_exports',
    label: 'Exportación Excel',
    helper: 'Reportes y conciliaciones descargables.',
  },
  {
    key: 'advanced_reports',
    label: 'Reportes avanzados',
    helper: 'Analítica operativa y financiera ampliada.',
  },
  {
    key: 'full_branding',
    label: 'Identidad visual completa',
    helper: 'Tema, logotipo y personalización avanzada.',
  },
  { key: 'mfa', label: 'Seguridad MFA', helper: 'Segundo factor para administradores.' },
];

function priceLabel(plan: BillingPlan) {
  const amount = plan.prices.find((price) => price.interval === 'MONTH')?.amount_minor;
  return amount === undefined ? '—' : `$${(amount / 100).toFixed(0)}/mes`;
}

export default function PlanCatalogManagement() {
  const { token } = useAuth();
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [overview, setOverview] = useState<BillingPlatformOverview | null>(null);
  const [openSection, setOpenSection] = useState<EditorSection | null>('identity');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [response, financial] = await Promise.all([
        billingService.listPlans(token),
        billingService.getPlatformOverview(token),
      ]);
      setPlans(response);
      setOverview(financial);
      setSelectedId((current) => current || response[0]?.id || '');
      setDirty(new Set());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudieron cargar los planes.');
    } finally {
      setLoading(false);
    }
  }, [token]);
  useEffect(() => void load(), [load]);

  const selected = useMemo(
    () => plans.find((plan) => plan.id === selectedId) ?? null,
    [plans, selectedId],
  );

  function selectPlan(planId: string) {
    if (planId === selectedId) return;
    if (dirty.has(selectedId)) {
      const continueEditing = window.confirm(
        'Este plan tiene cambios sin guardar. Puedes cambiar de plan y volver después; los cambios permanecerán en esta sesión. ¿Continuar?',
      );
      if (!continueEditing) return;
    }
    setSelectedId(planId);
    setOpenSection('identity');
  }

  function update(mutate: (plan: BillingPlan) => BillingPlan) {
    if (!selected) return;
    setPlans((current) => current.map((plan) => (plan.id === selected.id ? mutate(plan) : plan)));
    setDirty((current) => new Set(current).add(selected.id));
  }

  async function save() {
    if (!token || !selected) return;
    setSaving(true);
    const monthly = selected.prices.find((price) => price.interval === 'MONTH');
    const yearly = selected.prices.find((price) => price.interval === 'YEAR');
    try {
      await billingService.updatePlan(
        selected.id,
        {
          name: selected.name,
          description: selected.description ?? '',
          is_active: selected.is_active,
          is_public: selected.is_public,
          trial_days: selected.trial_days,
          sort_order: selected.sort_order,
          limits: selected.limits,
          features: selected.features,
          ...(monthly ? { monthly_amount_minor: monthly.amount_minor } : {}),
          ...(yearly ? { yearly_amount_minor: yearly.amount_minor } : {}),
        },
        token,
      );
      toast.success(`${selected.name} actualizado.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el plan.');
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return (
      <div className="animate-pulse rounded-[28px] border border-border bg-surface p-10 text-muted">
        Cargando catálogo…
      </div>
    );
  if (!selected)
    return (
      <div className="rounded-[28px] border border-dashed border-border bg-surface p-10 text-center text-muted">
        No hay planes configurados.
      </div>
    );

  const isTrial = selected.code === 'TRIAL_90';
  const isDirty = dirty.has(selected.id);

  return (
    <section data-tour="plan-catalog-workspace" className="space-y-5 pb-10">
      <header className="relative overflow-hidden rounded-[30px] border border-card-border bg-linear-to-br from-surface-warm via-surface to-surface-soft p-6 shadow-theme-soft sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent opacity-[0.08] blur-3xl" />
        <div className="relative flex flex-col justify-between gap-6 xl:flex-row xl:items-end">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-border-soft bg-surface px-3 py-1.5 text-xs font-semibold uppercase tracking-[.18em] text-accent">
              <Layers3 className="h-3.5 w-3.5" />
              Catálogo comercial
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-fg-strong sm:text-4xl">
              Planes, precios y capacidades
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
              Administra la oferta de Bukky sin alterar las condiciones históricas de suscripciones
              existentes.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Metric value={plans.length} label="Planes" />
            <Metric value={plans.filter((p) => p.is_active).length} label="Activos" />
            <Metric value={plans.filter((p) => p.is_public).length} label="Públicos" />
          </div>
        </div>
      </header>

      {overview && (
        <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          <FinancialMetric
            label="MRR estimado"
            value={`$${(Number(overview.summary.mrr_minor) / 100).toFixed(2)}`}
          />
          <FinancialMetric
            label="Cobrado histórico"
            value={`$${(Number(overview.summary.collected_minor) / 100).toFixed(2)}`}
          />
          <FinancialMetric
            label="Por cobrar"
            value={`$${(Number(overview.summary.outstanding_minor) / 100).toFixed(2)}`}
          />
          <FinancialMetric
            label="Suscripciones activas"
            value={overview.summary.subscriptions_active}
          />
          <FinancialMetric label="Trials activos" value={overview.summary.trials_active} />
        </section>
      )}

      {overview && (
        <details className="group overflow-hidden rounded-[26px] border border-card-border bg-surface shadow-theme-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 transition hover:bg-surface-soft/60 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span>
              <strong className="block text-sm text-fg-strong">Distribución y vencimientos</strong>
              <span className="mt-0.5 block text-xs text-muted">
                Consulta qué planes están activos y cuáles vencen próximamente
              </span>
            </span>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface-soft text-muted">
              <ChevronDown className="h-4 w-4 transition-transform duration-300 group-open:rotate-180" />
            </span>
          </summary>
          <section className="grid gap-5 border-t border-border-soft p-5 lg:grid-cols-[.8fr_1.2fr] sm:p-6">
            <div className="rounded-[26px] border border-card-border bg-surface p-5 shadow-theme-card">
              <h2 className="font-semibold">Distribución por plan</h2>
              <div className="mt-4 space-y-3">
                {overview.by_plan.map((row) => (
                  <div
                    key={row.code}
                    className="flex items-center justify-between rounded-xl bg-surface-soft px-4 py-3 text-sm"
                  >
                    <span>{row.name}</span>
                    <strong>{row.count}</strong>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-[26px] border border-card-border bg-surface p-5 shadow-theme-card">
              <h2 className="font-semibold">Próximos vencimientos</h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-muted">
                    <tr>
                      <th className="pb-2">Negocio</th>
                      <th>Plan</th>
                      <th>Estado</th>
                      <th>Vence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.upcoming.slice(0, 8).map((row) => (
                      <tr key={row.tenant_id} className="border-t border-border-soft">
                        <td className="py-3 font-medium">{row.tenant_name}</td>
                        <td>{row.plan_name}</td>
                        <td>{row.status}</td>
                        <td>{new Date(row.current_period_end).toLocaleDateString('es-VE')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </details>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="space-y-3 xl:sticky xl:top-5">
          <div className="rounded-[26px] border border-card-border bg-surface-panel p-3 shadow-theme-card">
            <div className="px-3 pb-3 pt-1">
              <p className="text-xs font-semibold uppercase tracking-[.16em] text-muted">
                Catálogo
              </p>
              <p className="mt-1 text-sm text-muted">Selecciona un plan para editar</p>
            </div>
            <div className="space-y-2">
              {plans.map((plan) => {
                const active = plan.id === selected.id;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => selectPlan(plan.id)}
                    className={`group w-full rounded-2xl border p-4 text-left transition ${active ? 'border-accent bg-accent text-accent-text shadow-theme-accent' : 'border-transparent bg-surface-soft hover:border-border hover:bg-surface'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${plan.is_active ? (active ? 'bg-white' : 'bg-success') : 'bg-neutral'}`}
                          />
                          <p className="truncate font-semibold">{plan.name}</p>
                          {dirty.has(plan.id) && (
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-white' : 'bg-warning'}`}
                            />
                          )}
                        </div>
                        <p className={`mt-1 text-xs ${active ? 'text-white/75' : 'text-muted'}`}>
                          {plan.code}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0" />
                    </div>
                    <div
                      className={`mt-4 flex items-end justify-between border-t pt-3 ${active ? 'border-white/20' : 'border-border-soft'}`}
                    >
                      <span className="text-xs opacity-75">
                        {plan.code === 'TRIAL_90' ? `${plan.trial_days} días` : 'Precio base'}
                      </span>
                      <strong>{plan.code === 'TRIAL_90' ? 'Gratis' : priceLabel(plan)}</strong>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="rounded-2xl border border-border-soft bg-surface-soft p-4 text-xs leading-5 text-muted">
            <ShieldCheck className="mb-2 h-4 w-4 text-accent" />
            <strong className="block text-fg">Cambios protegidos</strong>Los precios se versionan y
            cada suscripción conserva su contrato.
          </div>
        </aside>

        <main className="overflow-hidden rounded-[30px] border border-card-border bg-surface-panel shadow-theme-card">
          <div className="sticky top-0 z-20 border-b border-border-soft bg-surface/95 px-5 py-5 backdrop-blur-xl sm:px-7">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div className="flex items-center gap-4">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-accent text-accent-text shadow-theme-accent-sm">
                  {isTrial ? (
                    <Sparkles className="h-5 w-5" />
                  ) : (
                    <BadgeDollarSign className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-2xl font-semibold text-fg-strong">{selected.name}</h2>
                    <Pill active={selected.is_active} />
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-muted">
                      {selected.is_public ? (
                        <Eye className="h-3 w-3" />
                      ) : (
                        <EyeOff className="h-3 w-3" />
                      )}
                      {selected.is_public ? 'Público' : 'Interno'}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {selected.code} · Orden {selected.sort_order}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void save()}
                disabled={!isDirty || saving}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-text shadow-theme-accent transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Guardando…' : isDirty ? 'Guardar cambios' : 'Sin cambios'}
              </button>
            </div>
          </div>

          <div className="space-y-6 p-5 sm:p-7">
            <Section
              open={openSection === 'identity'}
              onToggle={() =>
                setOpenSection((current) => (current === 'identity' ? null : 'identity'))
              }
              eyebrow="Información comercial"
              title="Identidad y publicación"
              description="Define cómo se presenta y distribuye este plan."
            >
              <div className="grid gap-4 lg:grid-cols-[1fr_160px]">
                <Field label="Nombre comercial">
                  <input
                    value={selected.name}
                    onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
                    className="h-12 w-full rounded-2xl border border-border bg-surface px-4 text-sm outline-none transition placeholder:text-muted/70 hover:border-border-strong focus:border-accent focus:ring-4 focus:ring-accent/10"
                  />
                </Field>
                <Field label="Orden">
                  <NumberStepper
                    min={0}
                    value={selected.sort_order}
                    onChange={(value) => update((p) => ({ ...p, sort_order: value }))}
                  />
                </Field>
              </div>
              <Field label="Descripción">
                <textarea
                  value={selected.description ?? ''}
                  onChange={(e) => update((p) => ({ ...p, description: e.target.value }))}
                  maxLength={280}
                  className="min-h-28 w-full resize-y rounded-2xl border border-border bg-surface px-4 py-3.5 text-sm leading-6 outline-none transition placeholder:text-muted/70 hover:border-border-strong focus:border-accent focus:ring-4 focus:ring-accent/10"
                />
              </Field>
              <div className="grid gap-3 md:grid-cols-2">
                <Toggle
                  checked={selected.is_active}
                  title="Plan activo"
                  helper="Permite nuevas asignaciones."
                  onChange={(value) => update((p) => ({ ...p, is_active: value }))}
                />
                <Toggle
                  checked={selected.is_public}
                  title="Visible para negocios"
                  helper="Aparece en el selector comercial."
                  onChange={(value) => update((p) => ({ ...p, is_public: value }))}
                />
              </div>
            </Section>

            <Section
              open={openSection === 'pricing'}
              onToggle={() =>
                setOpenSection((current) => (current === 'pricing' ? null : 'pricing'))
              }
              eyebrow={isTrial ? 'Periodo de prueba' : 'Monetización'}
              title={isTrial ? 'Duración del trial' : 'Precios vigentes'}
              description={
                isTrial
                  ? 'Define la ventana de evaluación.'
                  : 'Un cambio crea una versión nueva sin reescribir el histórico.'
              }
            >
              {isTrial ? (
                <div className="max-w-sm">
                  <Field label="Días de prueba">
                    <NumberStepper
                      min={1}
                      value={selected.trial_days}
                      suffix="días"
                      onChange={(value) => update((p) => ({ ...p, trial_days: value }))}
                    />
                  </Field>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  <Price
                    label="Facturación mensual"
                    suffix="por mes"
                    value={selected.prices.find((p) => p.interval === 'MONTH')?.amount_minor ?? 0}
                    onChange={(value) =>
                      update((plan) => ({
                        ...plan,
                        prices: plan.prices.map((p) =>
                          p.interval === 'MONTH'
                            ? { ...p, amount_minor: Math.round(value * 100) }
                            : p,
                        ),
                      }))
                    }
                  />
                  <Price
                    label="Facturación anual"
                    suffix="por año"
                    value={selected.prices.find((p) => p.interval === 'YEAR')?.amount_minor ?? 0}
                    onChange={(value) =>
                      update((plan) => ({
                        ...plan,
                        prices: plan.prices.map((p) =>
                          p.interval === 'YEAR'
                            ? { ...p, amount_minor: Math.round(value * 100) }
                            : p,
                        ),
                      }))
                    }
                  />
                </div>
              )}
            </Section>

            <Section
              open={openSection === 'limits'}
              onToggle={() => setOpenSection((current) => (current === 'limits' ? null : 'limits'))}
              eyebrow="Capacidad"
              title="Límites operacionales"
              description="Se aplican al crear o reactivar recursos."
            >
              <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {limits.map(({ key, label, helper, icon: Icon }) => (
                  <div
                    key={key}
                    className="rounded-2xl border border-border-soft bg-surface p-4 transition focus-within:border-accent focus-within:shadow-theme-accent-sm"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <span className="grid h-8 w-8 place-items-center rounded-xl bg-surface-soft text-accent">
                        <Icon className="h-4 w-4" />
                      </span>
                      {label}
                    </span>
                    <NumberStepper
                      min={1}
                      value={selected.limits[key]}
                      onChange={(value) =>
                        update((p) => ({
                          ...p,
                          limits: { ...p.limits, [key]: value },
                        }))
                      }
                      className="mt-3"
                    />
                    <span className="mt-1 block text-xs leading-5 text-muted">{helper}</span>
                  </div>
                ))}
              </div>
            </Section>

            <Section
              open={openSection === 'features'}
              onToggle={() =>
                setOpenSection((current) => (current === 'features' ? null : 'features'))
              }
              eyebrow="Entitlements"
              title="Funcionalidades incluidas"
              description="Capacidades habilitadas para el negocio."
            >
              <div className="grid gap-3 md:grid-cols-2">
                {features.map(({ key, label, helper }) => (
                  <Toggle
                    key={key}
                    checked={Boolean(selected.features[key])}
                    title={label}
                    helper={helper}
                    onChange={(value) =>
                      update((p) => ({ ...p, features: { ...p.features, [key]: value } }))
                    }
                  />
                ))}
              </div>
              <div className="mt-4 max-w-md">
                <Field label="Historial de auditoría">
                  <IconInput icon={Clock3}>
                    <input
                      type="number"
                      min={1}
                      value={Number(selected.features.audit_history_days ?? 30)}
                      onChange={(e) =>
                        update((p) => ({
                          ...p,
                          features: { ...p.features, audit_history_days: Number(e.target.value) },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-surface py-3 pl-12 pr-16 text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">
                      días
                    </span>
                  </IconInput>
                </Field>
              </div>
            </Section>
          </div>
        </main>
      </div>
    </section>
  );
}

function FinancialMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-card-border bg-surface px-4 py-3 shadow-theme-card transition hover:-translate-y-0.5 hover:shadow-theme-row">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold text-fg-strong">{value}</p>
    </div>
  );
}

function Metric({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-20 rounded-2xl border border-border-soft bg-surface/80 px-4 py-3 text-center shadow-theme-soft-sm">
      <p className="text-2xl font-semibold text-fg-strong">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}
function Pill({ active }: { active: boolean }) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${active ? 'bg-surface-success text-success' : 'bg-surface-soft text-muted'}`}
    >
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}
function Section({
  open,
  onToggle,
  eyebrow,
  title,
  description,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`overflow-hidden rounded-[24px] border bg-surface transition duration-300 ${open ? 'border-accent/40 shadow-theme-accent-sm' : 'border-border-soft hover:border-border'}`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left transition hover:bg-surface-soft/60 sm:px-6"
      >
        <span>
          <span className="block text-[11px] font-semibold uppercase tracking-[.18em] text-accent">
            {eyebrow}
          </span>
          <span className="mt-1 block text-lg font-semibold text-fg-strong">{title}</span>
          <span className="mt-1 block text-sm leading-6 text-muted">{description}</span>
        </span>
        <span
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition ${open ? 'bg-accent text-accent-text' : 'bg-surface-soft text-muted'}`}
        >
          <ChevronDown
            className={`h-5 w-5 transition-transform duration-300 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
      <div
        className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="overflow-hidden">
          <div className="space-y-5 border-t border-border-soft bg-surface-soft/30 p-5 sm:p-6">
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-fg-label">{label}</span>
      <span className="mt-2 block">{children}</span>
    </label>
  );
}
function IconInput({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <span className="relative block">
      <Icon className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
      {children}
    </span>
  );
}
function Toggle({
  checked,
  title,
  helper,
  onChange,
}: {
  checked: boolean;
  title: string;
  helper: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition duration-200 active:scale-[.995] ${checked ? 'border-accent bg-surface shadow-theme-accent-sm' : 'border-border-soft bg-surface/60 hover:border-border hover:bg-surface'}`}
    >
      <span>
        <strong className="block text-sm">{title}</strong>
        <span className="mt-1 block text-xs leading-5 text-muted">{helper}</span>
      </span>
      <span
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-accent' : 'bg-border-strong'}`}
      >
        <span
          className={`absolute top-1 grid h-5 w-5 place-items-center rounded-full bg-white shadow transition ${checked ? 'left-6' : 'left-1'}`}
        >
          {checked && <Check className="h-3 w-3 text-accent" />}
        </span>
      </span>
    </button>
  );
}
function NumberStepper({
  value,
  min = 0,
  suffix,
  className = '',
  onChange,
}: {
  value: number;
  min?: number;
  suffix?: string;
  className?: string;
  onChange: (value: number) => void;
}) {
  const commit = (next: number) => onChange(Math.max(min, Number.isFinite(next) ? next : min));
  return (
    <span
      className={`flex h-12 w-full items-center overflow-hidden rounded-2xl border border-border bg-surface transition hover:border-border-strong focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/10 ${className}`}
    >
      <button
        type="button"
        aria-label="Reducir valor"
        disabled={value <= min}
        onClick={() => commit(value - 1)}
        className="grid h-full w-11 shrink-0 place-items-center border-r border-border-soft text-muted transition hover:bg-surface-soft hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        type="number"
        min={min}
        value={value}
        onChange={(event) => commit(Number(event.target.value))}
        className="min-w-0 flex-1 appearance-none bg-transparent px-3 text-center text-base font-semibold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      {suffix && <span className="pr-2 text-xs font-medium text-muted">{suffix}</span>}
      <button
        type="button"
        aria-label="Aumentar valor"
        onClick={() => commit(value + 1)}
        className="grid h-full w-11 shrink-0 place-items-center border-l border-border-soft text-muted transition hover:bg-surface-soft hover:text-accent"
      >
        <Plus className="h-4 w-4" />
      </button>
    </span>
  );
}
function Price({
  label,
  suffix,
  value,
  onChange,
}: {
  label: string;
  suffix: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="rounded-2xl border border-border-soft bg-surface p-5 shadow-theme-row transition hover:border-border-strong focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/10">
      <span className="flex items-center justify-between">
        <strong className="text-sm">{label}</strong>
        <span className="rounded-full bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-muted">
          USD
        </span>
      </span>
      <span className="mt-5 flex items-baseline gap-2">
        <span className="text-2xl font-semibold text-muted">$</span>
        <input
          type="number"
          min={0}
          step="0.01"
          value={(value / 100).toFixed(2)}
          onChange={(e) => onChange(Number(e.target.value))}
          className="min-w-0 flex-1 bg-transparent text-3xl font-semibold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="text-xs text-muted">{suffix}</span>
      </span>
    </label>
  );
}
