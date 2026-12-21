'use client';

import BusinessGeneralSettingsPanel from '@/modules/settings/components/BusinessGeneralSettingsPanel';
import SecuritySettingsPanel from '@/modules/settings/components/SecuritySettingsPanel';
import TenantSettingsPanel from '@/modules/settings/components/TenantSettingsPanel';
import { Building2, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useCanConfigure } from '@/context/ProductAccessContext';
import { billingService } from '@/modules/billing/services/billing.service';

type SettingsSection = 'general' | 'builder' | 'security';

type SettingsNavItem = {
  id: SettingsSection;
  title: string;
  description: string;
  icon: LucideIcon;
};

const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  {
    id: 'general',
    title: 'General',
    description: 'Datos del negocio y cuenta',
    icon: Building2,
  },
  {
    id: 'builder',
    title: 'Theme builder',
    description: 'Marca, colores y recursos',
    icon: Sparkles,
  },
  {
    id: 'security',
    title: 'Seguridad',
    description: 'MFA y sesiones activas',
    icon: ShieldCheck,
  },
];

export default function SettingsWorkspace() {
  const { token, user } = useAuth();
  const canConfigure = useCanConfigure();
  const [activeSection, setActiveSection] = useState<SettingsSection>('general');
  const [brandingIncluded, setBrandingIncluded] = useState(true);
  useEffect(() => {
    if (!token || user?.role !== 'TENANT_ADMIN') return;
    billingService
      .getMine(token)
      .then((billing) =>
        setBrandingIncluded(Boolean(billing.subscription?.features_snapshot.full_branding)),
      )
      .catch(() => setBrandingIncluded(false));
  }, [token, user?.role]);
  const activeItem =
    SETTINGS_NAV_ITEMS.find((item) => item.id === activeSection) ?? SETTINGS_NAV_ITEMS[0];

  return (
    <section data-tour="settings-page" className="space-y-5">
      <div
        data-tour="settings-sidebar"
        className="rounded-[28px] border border-card-border bg-card p-3 shadow-theme-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">
              Configuración
            </p>
            <h2 className="mt-1 text-lg font-semibold text-fg-strong">{activeItem.title}</h2>
          </div>
          <p className="text-sm text-muted">{activeItem.description}</p>
        </div>

        <nav
          data-tour="settings-section-nav"
          className="mt-2 grid gap-2 md:grid-cols-3"
          aria-label="Secciones de configuración"
        >
          {SETTINGS_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition duration-300 ${
                  isActive
                    ? 'bg-accent text-accent-text shadow-theme-accent'
                    : 'text-fg-secondary hover:bg-surface-soft hover:text-fg-strong'
                }`}
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition duration-300 ${
                    isActive
                      ? 'border-inverse-20 bg-inverse-15 text-accent-text'
                      : 'border-card-border bg-surface text-fg-secondary group-hover:text-accent'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{item.title}</span>
                  <span
                    className={`mt-0.5 block truncate text-xs ${
                      isActive ? 'text-accent-text/75' : 'text-muted'
                    }`}
                  >
                    {item.description}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div
        key={activeSection}
        data-tour="settings-active-section"
        className="min-w-0 animate-[settingsFadeIn_260ms_ease-out]"
      >
        {activeSection === 'general' ? (
          <fieldset disabled={!canConfigure}>
            <BusinessGeneralSettingsPanel />
          </fieldset>
        ) : null}

        {activeSection === 'builder' && brandingIncluded ? (
          <fieldset disabled={!canConfigure}>
            <TenantSettingsPanel />
          </fieldset>
        ) : null}
        {activeSection === 'builder' && !brandingIncluded ? (
          <div className="rounded-[28px] border border-warning bg-card p-8 text-center shadow-theme-card">
            <Sparkles className="mx-auto h-10 w-10 text-accent" />
            <h3 className="mt-4 text-2xl font-semibold">Identidad visual completa</h3>
            <p className="mx-auto mt-2 max-w-xl text-sm text-muted">
              La edición de colores, marca, logo y favicon requiere un plan con branding completo.
            </p>
            <a
              href="/billing"
              className="mt-5 inline-flex rounded-xl bg-accent px-5 py-3 font-semibold text-accent-text"
            >
              Ver planes
            </a>
          </div>
        ) : null}

        {activeSection === 'security' ? <SecuritySettingsPanel /> : null}
      </div>

      <style jsx global>{`
        @keyframes settingsFadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </section>
  );
}
