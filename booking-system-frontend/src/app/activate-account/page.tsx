'use client';

import { businessSetupSteps } from '@/modules/onboarding/components/SetupVisual';
import OnboardingLayout from '@/modules/onboarding/components/OnboardingLayout';
import PasswordRequirements from '@/modules/auth/components/PasswordRequirements';
import {
  setAccessToken,
  syncCsrfTokenFromCookie,
} from '@/modules/auth/services/auth-session.service';
import { authService } from '@/modules/auth/services/auth.service';
import Button from '@/modules/ui/Button';
import Input from '@/modules/ui/Input';
import { isStrongPassword } from '@/utils/validation';
import { ArrowLeft, Eye, EyeOff, MailCheck } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useEffect, useRef, useState } from 'react';

function ActivateAccountFallback() {
  return (
    <OnboardingLayout steps={['Cuenta']} current={0}>
      <p role="status">Preparando el enlace seguro…</p>
    </OnboardingLayout>
  );
}

function ActivateAccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const didResolveRef = useRef(false);

  const [token, setToken] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [steps, setSteps] = useState(['Cuenta']);
  const [isResolving, setIsResolving] = useState(true);
  const [resolveError, setResolveError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (didResolveRef.current) return;

    const rawToken = searchParams.get('token')?.trim() ?? '';
    if (!rawToken) {
      setResolveError('El enlace no es válido o ya no está disponible.');
      setIsResolving(false);
      didResolveRef.current = true;
      return;
    }

    didResolveRef.current = true;
    setToken(rawToken);

    void authService
      .resolveTenantAdminOnboarding({ token: rawToken })
      .then((response) => {
        setEmail(response.email);
        setTenantName(response.tenant.name);
        setName(response.name);
        setSteps([
          'Cuenta',
          ...(response.tenant.setup_pending
            ? businessSetupSteps(response.tenant.operating_model)
            : []),
        ]);

        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/activate-account');
        }
      })
      .catch((error) => {
        setResolveError(error instanceof Error ? error.message : 'No se pudo validar este enlace.');
      })
      .finally(() => {
        setIsResolving(false);
      });
  }, [searchParams]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError('');

    const normalizedName = name.trim();
    if (!normalizedName) {
      setSubmitError('Debes confirmar tu nombre.');
      return;
    }

    if (!isStrongPassword(password)) {
      setSubmitError('La contraseña no cumple los requisitos de seguridad.');
      return;
    }

    if (password !== confirmPassword) {
      setSubmitError('Las contraseñas no coinciden.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await authService.completeTenantAdminOnboarding({
        token,
        name: normalizedName,
        password,
      });

      if (response.access_token) {
        setAccessToken(response.access_token);
        syncCsrfTokenFromCookie();
        router.replace('/setup');
      } else router.push('/?notice=access-ready&email=' + encodeURIComponent(response.email));
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo completar el acceso.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <OnboardingLayout
      steps={steps}
      current={0}
      businessName={tenantName}
      action={
        <button
          type="button"
          onClick={() => router.push('/')}
          className="inline-flex items-center gap-2 text-sm text-fg-secondary hover:text-fg-strong"
        >
          <ArrowLeft className="h-4 w-4" /> Volver al login
        </button>
      }
    >
      <h2 className="text-fg-strong">Tu comienzo en Bukky</h2>
      <p className="mt-2 text-sm text-fg-secondary">
        Confirma tu nombre y crea una contraseña para acceder a tu negocio. Te acompañamos en cada
        paso.
      </p>

      {isResolving ? (
        <div className="mt-6 rounded-2xl border border-border bg-surface-soft px-4 py-5 text-sm text-fg-secondary">
          Validando enlace seguro...
        </div>
      ) : resolveError ? (
        <div className="mt-6 space-y-4">
          <div
            role="alert"
            className="rounded-2xl border border-border-danger bg-surface-danger px-4 py-4 text-sm text-danger"
          >
            {resolveError}
          </div>
          <Button
            type="button"
            onClick={() => router.push('/forgot-password')}
            className="h-11 w-full rounded-xl bg-accent text-accent-text hover:bg-accent-hover"
          >
            Solicitar un nuevo enlace
          </Button>
        </div>
      ) : (
        <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
          <div className="flex items-start gap-3 rounded-xl border border-border-success bg-surface-success px-4 py-3 text-sm text-success">
            <MailCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-medium">Correo verificado</p>
              <p className="mt-1 break-all">{email}</p>
            </div>
          </div>

          <Input
            label="Nombre"
            id="activate-account-name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Tu nombre"
            maxLength={120}
            required
            className="h-12 border-border bg-surface-soft text-fg"
          />

          <div>
            <label
              htmlFor="activate-account-password"
              className="mb-2 block text-sm font-medium text-fg-strong"
            >
              Nueva contraseña
            </label>
            <div className="relative">
              <input
                id="activate-account-password"
                autoComplete="new-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Contraseña"
                required
                className="h-12 w-full rounded-lg border border-border bg-surface-soft px-3 pr-11 text-fg"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center text-fg-secondary transition-colors hover:text-fg-strong"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <PasswordRequirements password={password} />

          <div>
            <label
              htmlFor="activate-account-confirm-password"
              className="mb-2 block text-sm font-medium text-fg-strong"
            >
              Confirmar contraseña
            </label>
            <div className="relative">
              <input
                id="activate-account-confirm-password"
                autoComplete="new-password"
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="********"
                required
                className="h-12 w-full rounded-lg border border-border bg-surface-soft px-3 pr-11 text-fg"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center text-fg-secondary transition-colors hover:text-fg-strong"
                aria-label={showConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {submitError ? (
            <div
              role="alert"
              className="rounded-2xl border border-border-danger bg-surface-danger px-4 py-3 text-sm text-danger"
            >
              {submitError}
            </div>
          ) : null}

          <Button
            type="submit"
            disabled={isSubmitting}
            className="h-12 w-full rounded-xl bg-accent text-accent-text hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? 'Guardando...' : 'Completar acceso'}
          </Button>
        </form>
      )}
    </OnboardingLayout>
  );
}

export default function ActivateAccountPage() {
  return (
    <Suspense fallback={<ActivateAccountFallback />}>
      <ActivateAccountContent />
    </Suspense>
  );
}
