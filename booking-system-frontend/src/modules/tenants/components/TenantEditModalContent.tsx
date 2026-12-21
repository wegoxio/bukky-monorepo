'use client';

import { Building2, CalendarDays, CreditCard, ShieldCheck } from 'lucide-react';
import Avatar from '@/modules/ui/Avatar';
import type { BillingPlan } from '@/types/billing.types';
import type { TenantFormState } from '@/types/tenant.types';
import { normalizeSlug } from '@/utils/format';

interface Props {
  form: TenantFormState;
  onOperatingModelChange: (value: 'TEAM' | 'SOLO_PROVIDER') => void;
  plans: BillingPlan[];
  isEditing: boolean;
  inviteAdminEnabled: boolean;
  inviteAdminName: string;
  inviteAdminEmail: string;
  onNameChange: (value: string) => void;
  onIsActiveChange: (value: boolean) => void;
  onInitialPlanChange: (value: string | null) => void;
  onInitialPlanIntervalChange: (value: 'MONTH' | 'YEAR') => void;
  onInitialPlanReasonChange: (value: string) => void;
  onInviteAdminEnabledChange: (value: boolean) => void;
  onInviteAdminNameChange: (value: string) => void;
  onInviteAdminEmailChange: (value: string) => void;
}

export default function TenantEditModalContent(props: Props): React.ReactNode {
  const { form, plans, isEditing } = props;
  const selectedPlan = plans.find((plan) => plan.id === form.initial_plan_id) ?? null;
  const isPaidPlan = Boolean(selectedPlan && selectedPlan.code !== 'TRIAL_90');
  const selectedPrice = selectedPlan?.prices.find(
    (price) => price.interval === form.initial_plan_interval,
  );
  return (
    <div className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[1.05fr_0.95fr]">
      <div className="space-y-4">
        {!isEditing && (
          <fieldset className="space-y-3 rounded-2xl border border-border-soft bg-surface p-4">
            <legend className="px-1 text-sm font-semibold">Cómo trabaja el negocio</legend>
            {(
              [
                ['SOLO_PROVIDER', 'Individual', 'El propietario atiende todos los servicios.'],
                ['TEAM', 'Equipo', 'Uno o varios profesionales con gestión de equipo.'],
              ] as const
            ).map(([value, label, description]) => (
              <label
                key={value}
                className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-surface-subtle"
              >
                <input
                  type="radio"
                  name="operating-model"
                  value={value}
                  checked={form.operating_model === value}
                  onChange={() => props.onOperatingModelChange(value)}
                  className="mt-1 accent-violet-600"
                />
                <span>
                  <strong className="block text-sm">{label}</strong>
                  <span className="text-xs text-muted">{description}</span>
                </span>
              </label>
            ))}
            <p className="text-xs text-muted">
              La modalidad no cambia el precio ni los límites del plan.
            </p>
          </fieldset>
        )}
        {isEditing && (
          <p className="text-sm text-muted">
            Modalidad: {form.operating_model === 'SOLO_PROVIDER' ? 'Individual' : 'Equipo'}. Puedes
            convertirla desde la ficha del negocio.
          </p>
        )}
        <Field label="Nombre" id="tenant-name">
          <input
            id="tenant-name"
            value={form.name}
            onChange={(event) => props.onNameChange(event.target.value)}
            className="w-full rounded-2xl border border-border bg-surface px-4 py-3 text-sm"
            placeholder="Ej: Salón Central"
            required
            maxLength={120}
          />
        </Field>
        <Field label="Slug" id="tenant-slug">
          <input
            id="tenant-slug"
            value={form.slug}
            readOnly
            className="w-full cursor-not-allowed rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-sm text-neutral"
            placeholder="salon-central"
            required
            maxLength={60}
          />
        </Field>
        {isEditing ? (
          <label className="flex items-center gap-2 rounded-2xl border border-border-soft bg-surface px-4 py-3 text-sm text-fg-label">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(event) => props.onIsActiveChange(event.target.checked)}
            />
            Negocio activo
          </label>
        ) : (
          <div className="space-y-3">
            <div className="space-y-3 rounded-2xl border border-border-soft bg-surface px-4 py-4">
              <div>
                <label
                  htmlFor="tenant-initial-plan"
                  className="text-sm font-semibold text-fg-label"
                >
                  Plan inicial
                </label>
                <p className="mt-1 text-xs text-muted">
                  Define el acceso y los límites disponibles desde el alta.
                </p>
              </div>
              <select
                id="tenant-initial-plan"
                value={form.initial_plan_id ?? ''}
                onChange={(event) => props.onInitialPlanChange(event.target.value || null)}
                className="w-full rounded-2xl border border-border bg-surface px-4 py-3 text-sm font-medium"
              >
                <option value="" disabled={form.operating_model === 'SOLO_PROVIDER'}>
                  Sin plan por ahora
                </option>
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}
                    {plan.code === 'TRIAL_90' ? ` · ${plan.trial_days} días` : ''}
                  </option>
                ))}
              </select>
              {isPaidPlan ? (
                <div className="space-y-3 border-t border-border-soft pt-3">
                  <div className="grid grid-cols-2 gap-2 rounded-2xl bg-surface-subtle p-1">
                    {(['MONTH', 'YEAR'] as const).map((interval) => (
                      <button
                        key={interval}
                        type="button"
                        onClick={() => props.onInitialPlanIntervalChange(interval)}
                        className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${form.initial_plan_interval === interval ? 'bg-accent text-white shadow-sm' : 'text-muted hover:text-fg'}`}
                      >
                        {interval === 'MONTH' ? 'Mensual' : 'Anual'}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-surface-subtle px-3 py-2 text-sm">
                    <span className="text-muted">Precio seleccionado</span>
                    <strong className="text-fg-strong">
                      {selectedPrice
                        ? `$${(selectedPrice.amount_minor / 100).toFixed(0)} USD`
                        : 'No disponible'}
                    </strong>
                  </div>
                  <Field label="Motivo de la asignación" id="tenant-plan-reason">
                    <textarea
                      id="tenant-plan-reason"
                      value={form.initial_plan_reason}
                      onChange={(event) => props.onInitialPlanReasonChange(event.target.value)}
                      className="min-h-20 w-full resize-none rounded-2xl border border-border bg-surface px-4 py-3 text-sm"
                      maxLength={500}
                      required
                    />
                  </Field>
                </div>
              ) : null}
            </div>
            <div className="space-y-3 rounded-2xl border border-border-soft bg-surface px-4 py-4">
              <label className="flex items-center gap-2 text-sm font-medium text-fg-label">
                <input
                  type="checkbox"
                  checked={props.inviteAdminEnabled || form.operating_model === 'SOLO_PROVIDER'}
                  disabled={form.operating_model === 'SOLO_PROVIDER'}
                  onChange={(event) => props.onInviteAdminEnabledChange(event.target.checked)}
                />
                {form.operating_model === 'SOLO_PROVIDER'
                  ? 'Propietario y profesional (obligatorio)'
                  : 'Invitar administrador ahora (opcional)'}
              </label>
              {props.inviteAdminEnabled || form.operating_model === 'SOLO_PROVIDER' ? (
                <div className="grid gap-3 md:grid-cols-2">
                  <Field label="Nombre" id="tenant-invite-admin-name">
                    <input
                      id="tenant-invite-admin-name"
                      value={props.inviteAdminName}
                      onChange={(event) => props.onInviteAdminNameChange(event.target.value)}
                      className="w-full rounded-2xl border border-border bg-surface px-4 py-3 text-sm"
                      placeholder="Ej: Ana López"
                      maxLength={120}
                    />
                  </Field>
                  <Field label="Email del administrador" id="tenant-invite-admin-email">
                    <input
                      id="tenant-invite-admin-email"
                      type="email"
                      value={props.inviteAdminEmail}
                      onChange={(event) => props.onInviteAdminEmailChange(event.target.value)}
                      className="w-full rounded-2xl border border-border bg-surface px-4 py-3 text-sm"
                      placeholder="admin@negocio.com"
                      maxLength={255}
                    />
                  </Field>
                </div>
              ) : null}
            </div>
            {form.operating_model === 'SOLO_PROVIDER' && (
              <p className="text-xs text-muted">
                Se creará su perfil profesional y recibirá una invitación. Después configura la
                sucursal, servicios y horario para habilitar las reservas.
              </p>
            )}
          </div>
        )}
      </div>
      <div className="space-y-4 rounded-[28px] border border-border bg-inverse-80 p-5">
        <div className="flex items-center gap-3">
          <Avatar name={form.name || 'Nuevo negocio'} />
          <div>
            <p className="font-semibold text-fg-strong">{form.name.trim() || 'Nuevo negocio'}</p>
            <p className="text-sm text-muted">{normalizeSlug(form.slug) || 'mi-negocio'}</p>
          </div>
        </div>
        <div className="grid gap-3">
          <Info
            icon={Building2}
            title="Identidad del negocio"
            text="El slug se usa como identificador estable para integraciones y enlaces."
          />
          <Info
            icon={ShieldCheck}
            title="Estado del negocio"
            text={
              isEditing
                ? form.is_active
                  ? 'El negocio seguirá habilitado para iniciar sesión.'
                  : 'El negocio quedará inactivo para administradores.'
                : 'El negocio se creará como activo por defecto.'
            }
          />
          {!isEditing ? (
            <Info
              icon={selectedPlan?.code === 'TRIAL_90' ? CalendarDays : CreditCard}
              title="Plan inicial"
              text={
                selectedPlan?.code === 'TRIAL_90'
                  ? `${selectedPlan.name}: acceso de prueba durante ${selectedPlan.trial_days} días.`
                  : selectedPlan
                    ? `${selectedPlan.name} con facturación ${form.initial_plan_interval === 'YEAR' ? 'anual' : 'mensual'}.`
                    : 'Sin plan: requerirá una asignación posterior para habilitar su capacidad comercial.'
              }
            />
          ) : null}
          {!isEditing ? (
            <Info
              icon={ShieldCheck}
              title="Invitación al administrador"
              text={
                props.inviteAdminEnabled || form.operating_model === 'SOLO_PROVIDER'
                  ? 'Al crear el negocio se intentará enviar la invitación al correo indicado.'
                  : 'Puedes crear el negocio y enviar invitaciones más tarde.'
              }
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-fg-label">
        {label}
      </label>
      {children}
    </div>
  );
}
function Info({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof Building2;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-2xl border border-border-soft bg-surface-panel-strong p-4">
      <div className="inline-flex items-center gap-2 text-sm font-medium text-fg">
        <Icon className="h-4 w-4 text-fg-icon" />
        {title}
      </div>
      <p className="mt-2 text-sm text-muted">{text}</p>
    </div>
  );
}
