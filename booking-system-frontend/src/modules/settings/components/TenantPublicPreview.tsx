'use client';

import Image from 'next/image';
import { ChevronRight, Clock, Monitor, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { defaultTenantSettings } from '@/modules/settings/config/default-tenant-settings';

type TenantPublicPreviewProps = {
  appName: string;
  logoUrl: string | null;
};

type PublicPreviewDevice = 'mobile' | 'desktop';

const publicPreviewAddress = 'Residencias Camorurco 2, Calle 122';

const publicPreviewSummary = [
  { label: 'Servicios', value: 'Sin seleccionar' },
  { label: 'Personas', value: '1' },
  { label: 'Profesional', value: 'Pendiente' },
  { label: 'Fecha / Hora', value: 'Pendiente' },
];

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'tu-negocio'
  );
}

export default function TenantPublicPreview({ appName, logoUrl }: TenantPublicPreviewProps) {
  const [device, setDevice] = useState<PublicPreviewDevice>('mobile');
  const businessName = appName.trim() || defaultTenantSettings.branding.appName;
  const businessSlug = slugify(businessName);
  const logoSource = logoUrl?.trim() || defaultTenantSettings.branding.logoUrl;

  const logoBox = (
    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-card-border bg-surface shadow-theme-soft-sm sm:h-14 sm:w-14">
      <Image
        src={logoSource}
        alt="Logo de marca"
        width={40}
        height={40}
        unoptimized
        className="h-9 w-9 rounded-md object-contain sm:h-10 sm:w-10"
        onError={(event) => {
          event.currentTarget.src = defaultTenantSettings.branding.logoUrl;
        }}
      />
    </div>
  );

  const locationCard = (
    <div className="rounded-2xl border border-accent bg-surface-warning-soft p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-fg-strong">{businessName}</p>
          <p className="mt-1 text-sm text-muted">{publicPreviewAddress}</p>
        </div>
        <span className="shrink-0 text-xs font-medium text-accent">Principal</span>
      </div>
    </div>
  );

  const continueButton = (
    <span className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-accent-text shadow-theme-accent">
      Continuar
      <ChevronRight className="h-4 w-4" />
    </span>
  );

  const quickSummary = (
    <div className="rounded-2xl border border-border-soft bg-surface-soft px-3 py-3">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Resumen rapido</p>
      <div className="mt-2 grid gap-2">
        <div>
          <p className="text-[11px] text-muted">Servicio</p>
          <p className="mt-0.5 truncate text-sm font-medium text-fg">Sin seleccionar</p>
        </div>
        <div>
          <p className="text-[11px] text-muted">Profesional</p>
          <p className="mt-0.5 truncate text-sm font-medium text-fg">Pendiente</p>
        </div>
        <div>
          <p className="text-[11px] text-muted">Fecha / Hora</p>
          <p className="mt-0.5 truncate text-sm font-medium text-fg">Pendiente</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          La reserva pública con la paleta del borrador. El cliente llega con el enlace o el QR del
          negocio.
        </p>
        <div className="inline-flex gap-1 rounded-2xl border border-card-border bg-surface-soft p-1">
          {(
            [
              { value: 'mobile', label: 'Móvil', icon: Smartphone },
              { value: 'desktop', label: 'PC', icon: Monitor },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setDevice(option.value)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                device === option.value
                  ? 'bg-accent text-accent-text shadow-theme-accent-sm'
                  : 'text-muted hover:bg-surface'
              }`}
            >
              <option.icon className="h-3.5 w-3.5" />
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {device === 'mobile' ? (
        <div className="flex flex-col items-center">
          <div className="w-[330px] max-w-full rounded-[40px] border border-border-strong bg-surface-panel p-2 shadow-theme-shell">
            <div className="overflow-hidden rounded-[32px] bg-app">
              <div className="flex items-center justify-between px-5 pb-1 pt-4 text-[10px] font-semibold text-muted">
                <span>9:41</span>
                <span className="h-4 w-16 rounded-full bg-[var(--text-primary)]" />
                <span>LTE · 82%</span>
              </div>

              <div className="space-y-3 p-3">
                <div className="rounded-[26px] border border-card-border bg-gradient-to-br from-surface-warm via-surface to-surface-soft p-4 shadow-theme-soft">
                  <div className="flex items-start gap-3">
                    {logoBox}
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                        Reserva online
                      </p>
                      <p className="mt-0.5 truncate text-[1.4rem] font-semibold tracking-[-0.03em] text-fg-strong">
                        {businessName}
                      </p>
                      <p className="mt-1 text-xs text-muted">Elige servicio y horario.</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-[28px] border border-card-border bg-surface-panel p-3 shadow-theme-card">
                  <div className="rounded-3xl border border-border-soft bg-surface p-4">
                    <div className="mb-4 flex flex-col gap-2">
                      <h5 className="text-base font-semibold text-fg-strong">
                        Paso 1: Selecciona la sucursal
                      </h5>
                      <span className="w-full rounded-full bg-surface-warning-soft px-3 py-1 text-xs font-medium text-warning">
                        Paso 1/5
                      </span>
                    </div>

                    {quickSummary}

                    <div className="mt-4">{locationCard}</div>

                    <div className="mt-4 flex justify-end">{continueButton}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <p className="mt-3 text-center text-[10px] text-muted">
            Vista móvil de /book/{businessSlug} · así se ve al escanear el QR
          </p>
        </div>
      ) : (
        <div className="rounded-[28px] border border-card-border bg-app p-4">
          <div className="rounded-[28px] border border-card-border bg-gradient-to-br from-surface-warm via-surface to-surface-soft p-6 shadow-theme-soft">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
              <div className="flex items-start gap-3 sm:items-center sm:gap-4">
                {logoBox}
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                    Reserva online
                  </p>
                  <p className="mt-1 truncate text-3xl font-semibold tracking-[-0.03em] text-fg-strong">
                    {businessName}
                  </p>
                  <p className="mt-2 max-w-2xl text-sm text-muted">
                    Selecciona servicios y horario disponible para completar tu cita.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-card-border bg-surface-soft px-4 py-3 md:min-w-64">
                <p className="text-xs uppercase tracking-[0.14em] text-muted">Comercio</p>
                <p className="mt-1 text-sm font-semibold text-fg-strong">{businessName}</p>
                <p className="mt-1 text-xs text-muted">/book/{businessSlug}</p>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-[28px] border border-card-border bg-surface-panel p-5 shadow-theme-card">
            <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
              <aside className="rounded-3xl border border-border-soft bg-surface p-4">
                <div className="rounded-2xl border border-border-soft bg-surface-soft p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                    Negocio
                  </p>
                  <div className="mt-2 flex items-center gap-2.5">
                    <Image
                      src={logoSource}
                      alt="Logo de marca"
                      width={36}
                      height={36}
                      unoptimized
                      className="h-9 w-9 shrink-0 rounded-xl border border-border-soft bg-surface object-contain p-1"
                      onError={(event) => {
                        event.currentTarget.src = defaultTenantSettings.branding.logoUrl;
                      }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-fg-strong">
                        {businessName}
                      </p>
                      <p className="truncate text-xs text-muted">{businessSlug}</p>
                    </div>
                  </div>
                </div>

                <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                  Resumen
                </p>

                <div className="mt-3 space-y-3">
                  {publicPreviewSummary.map((item) => (
                    <div key={item.label}>
                      <p className="text-xs text-muted">{item.label}</p>
                      <p className="mt-0.5 text-sm font-medium text-fg-strong">{item.value}</p>
                    </div>
                  ))}

                  <div>
                    <p className="text-xs text-muted">Duracion</p>
                    <p className="mt-0.5 flex items-center gap-1 text-sm font-medium text-fg-strong">
                      <Clock className="h-4 w-4" />
                      --
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-muted">Total estimado</p>
                    <p className="mt-0.5 text-sm font-medium text-fg-strong">0.00 USD</p>
                  </div>
                </div>
              </aside>

              <div className="min-h-[300px] rounded-3xl border border-border-soft bg-surface p-4">
                <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <h5 className="text-lg font-semibold text-fg-strong">
                    Paso 1: Selecciona la sucursal
                  </h5>
                  <span className="self-start rounded-full bg-surface-warning-soft px-3 py-1 text-xs font-medium text-warning sm:self-auto">
                    Paso 1/5
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">{locationCard}</div>

                <div className="mt-4 flex justify-end">{continueButton}</div>
              </div>
            </div>
          </div>

          <p className="mt-3 text-center text-[10px] text-muted">
            Vista de escritorio de /book/{businessSlug}
          </p>
        </div>
      )}
    </div>
  );
}
