'use client';

import { useAuth } from '@/context/AuthContext';
import {
  fetchEmailPreview,
  type EmailPreviewRequest,
  type EmailPreviewResult,
} from '@/modules/settings/services/email-preview.service';
import type { TenantThemeSettings } from '@/types/tenant-settings.types';
import { AlertTriangle, LoaderCircle, Mail, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

type TenantEmailPreviewProps = {
  theme: TenantThemeSettings;
  appName: string;
  logoUrl: string | null;
  active?: boolean;
};

const PREVIEW_DEBOUNCE_MS = 500;

export default function TenantEmailPreview({
  theme,
  appName,
  logoUrl,
  active = true,
}: TenantEmailPreviewProps) {
  const { token } = useAuth();
  const [preview, setPreview] = useState<EmailPreviewResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const requestIdRef = useRef(0);

  const request = useMemo<EmailPreviewRequest>(() => {
    const normalizedAppName = appName.trim();

    const payload: EmailPreviewRequest = {
      theme: {
        primary: theme.primary,
        secondary: theme.secondary,
        tertiary: theme.tertiary,
        textPrimary: theme.textPrimary,
        textSecondary: theme.textSecondary,
      },
      appName: normalizedAppName || undefined,
    };

    const normalizedLogoUrl = logoUrl?.trim();
    if (normalizedLogoUrl && !normalizedLogoUrl.startsWith('blob:')) {
      payload.logoUrl = normalizedLogoUrl;
    }

    return payload;
  }, [appName, logoUrl, theme]);

  useEffect(() => {
    if (!token || !active) return;

    const timeout = window.setTimeout(() => {
      const requestId = ++requestIdRef.current;
      setIsLoading(true);

      fetchEmailPreview(request, token)
        .then((result) => {
          if (requestId !== requestIdRef.current) return;
          setPreview(result);
          setErrorMessage('');
        })
        .catch((error: unknown) => {
          if (requestId !== requestIdRef.current) return;
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'No se pudo generar la vista previa del correo.',
          );
        })
        .finally(() => {
          if (requestId !== requestIdRef.current) return;
          setIsLoading(false);
        });
    }, PREVIEW_DEBOUNCE_MS);

    return () => window.clearTimeout(timeout);
  }, [active, request, token]);

  const hasPendingLogo = Boolean(logoUrl?.trim().startsWith('blob:'));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted">
          El correo de confirmación que recibe el cliente, con los colores que estás ajustando.
          Permite validar la paleta antes de aplicarla.
        </p>
        <div className="inline-flex items-center gap-2 rounded-full border border-card-border bg-surface px-3 py-1 text-xs font-medium text-muted">
          {isLoading ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Mail className="h-3.5 w-3.5 text-fg-secondary" />
          )}
          {isLoading ? 'Actualizando...' : 'Plantilla real'}
        </div>
      </div>

      {errorMessage ? (
        <p className="flex items-start gap-2 rounded-2xl border border-border-danger bg-surface-danger-soft px-4 py-3 text-sm text-danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {errorMessage}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-[22px] border border-card-border bg-surface">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-border-soft bg-surface-soft px-4 py-3 text-xs text-muted">
          <span>
            De: <span className="font-semibold text-fg-secondary">{appName || 'Bukky'}</span>
          </span>
          <span>
            Para: <span className="font-semibold text-fg-secondary">cliente@ejemplo.com</span>
          </span>
        </div>

        <div className="border-b border-border-soft bg-surface px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Asunto</p>
          <p className="mt-1 text-sm font-semibold text-fg-strong">
            {preview?.subject ?? 'Generando asunto...'}
          </p>
        </div>

        {preview ? (
          <iframe
            title="Vista previa del correo"
            srcDoc={preview.html}
            sandbox=""
            className="h-[720px] w-full border-0 bg-white"
          />
        ) : (
          <div className="grid h-[320px] place-items-center bg-surface-soft">
            <p className="text-sm text-muted">Preparando la plantilla del correo...</p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-start gap-2 rounded-2xl border border-card-border bg-surface-soft px-4 py-3 text-xs text-muted">
        <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <p>
          Los datos del correo son de ejemplo. Esta vista usa los colores que todavía no has
          guardado, para que puedas corregirlos antes de aplicar los cambios.
          {hasPendingLogo ? ' El logo nuevo se verá en el correo al aplicar los cambios.' : ''}
        </p>
      </div>
    </div>
  );
}
