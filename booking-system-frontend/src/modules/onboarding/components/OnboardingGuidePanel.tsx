'use client';
import { useProductAccess } from '@/context/ProductAccessContext';

import { useAuth } from '@/context/AuthContext';
import { billingService } from '@/modules/billing/services/billing.service';
import {
  getOnboardingModuleAvailability,
  type OnboardingAvailability,
} from '@/modules/onboarding/config/onboarding-availability';
import {
  getOnboardingModulesForRole,
  ONBOARDING_EMPTY_ICON,
  type OnboardingModule,
} from '@/modules/onboarding/config/onboarding-modules';
import { onboardingService } from '@/modules/onboarding/services/onboarding.service';
import { consumeOnboardingAutoStart } from '@/modules/onboarding/utils/onboarding-auto-start';
import {
  getModuleProgressKey,
  orderModulesByCompletion,
} from '@/modules/onboarding/utils/onboarding-module-order';
import { emitOnboardingProgressChanged } from '@/modules/onboarding/utils/onboarding-progress-events';
import type { OnboardingProgressItem } from '@/types/onboarding.types';
import type { OperatingModel } from '@/types/tenant.types';
import type { Driver, DriveStep } from 'driver.js';
import {
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Info,
  LoaderCircle,
  LockKeyhole,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

function isDesktopViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function filterAvailableSteps(steps: DriveStep[]): DriveStep[] {
  return steps.filter((step) => {
    if (!step.element || typeof step.element !== 'string') return true;
    return Boolean(document.querySelector(step.element));
  });
}

function isElementStep(step: DriveStep): boolean {
  return typeof step.element === 'string';
}

async function waitForAvailableTourSteps(steps: DriveStep[]): Promise<DriveStep[]> {
  const expectedElementStepCount = steps.filter(isElementStep).length;
  let latestAvailableSteps = filterAvailableSteps(steps);

  for (let attempt = 0; attempt < 28; attempt += 1) {
    latestAvailableSteps = filterAvailableSteps(steps);
    const availableElementStepCount = latestAvailableSteps.filter(isElementStep).length;

    if (expectedElementStepCount === 0 || availableElementStepCount >= expectedElementStepCount) {
      return latestAvailableSteps;
    }

    await wait(180);
  }

  return latestAvailableSteps;
}

export default function OnboardingGuidePanel() {
  const router = useRouter();
  const pathname = usePathname();
  const { token, user } = useAuth();
  const { tenant, ready: isAccessReady } = useProductAccess();
  const [isOpen, setIsOpen] = useState(false);
  const [isLoadingProgress, setIsLoadingProgress] = useState(false);
  const [hasLoadedProgress, setHasLoadedProgress] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [runningModuleKey, setRunningModuleKey] = useState<string | null>(null);
  const [completedModules, setCompletedModules] = useState<OnboardingProgressItem[]>([]);
  const [planFeatures, setPlanFeatures] = useState<Record<string, boolean | number> | null>(null);
  const [isPlanReady, setIsPlanReady] = useState(false);
  const driverRef = useRef<Driver | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const pendingModuleRef = useRef<OnboardingModule | null>(null);
  const runningModuleRef = useRef<OnboardingModule | null>(null);
  const autoStartAttemptedRef = useRef(false);
  const pathnameRef = useRef(pathname);
  const planFeaturesRef = useRef<Record<string, boolean | number> | null>(null);
  const planRequestRef = useRef<Promise<void> | null>(null);
  const operatingModelRef = useRef<OperatingModel | null>(null);

  const userId = user?.id;
  const userRole = user?.role;

  const modules = useMemo(() => {
    if (!user) return [];
    return getOnboardingModulesForRole(user.role, tenant?.operating_model);
  }, [user, tenant?.operating_model]);

  const requiresEntitlement = useMemo(
    () => modules.some((module) => Boolean(module.requirement)),
    [modules],
  );

  const completedKeys = useMemo(() => {
    return new Set(completedModules.map((item) => `${item.module_key}:${item.version}`));
  }, [completedModules]);

  const orderedModules = useMemo(
    () => orderModulesByCompletion(modules, completedKeys),
    [completedKeys, modules],
  );

  const completedCount = modules.filter((module) =>
    completedKeys.has(getModuleProgressKey(module)),
  ).length;
  const progressPercent = modules.length ? Math.round((completedCount / modules.length) * 100) : 0;
  const EmptyIcon = ONBOARDING_EMPTY_ICON;

  const loadProgress = useCallback(async () => {
    if (!token) return;
    setIsLoadingProgress(true);
    setHasLoadedProgress(false);
    try {
      const response = await onboardingService.getProgress(token);
      setCompletedModules(response.modules);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudo cargar el progreso de la guía.';
      toast.error(message);
    } finally {
      setIsLoadingProgress(false);
      setHasLoadedProgress(true);
    }
  }, [token]);

  const upsertCompletedModule = useCallback((completedModule: OnboardingProgressItem) => {
    setCompletedModules((current) => {
      const next = current.filter(
        (item) =>
          !(
            item.module_key === completedModule.module_key &&
            item.version === completedModule.version
          ),
      );
      return [...next, completedModule];
    });
  }, []);

  const markModuleCompleted = useCallback(
    async (module: OnboardingModule) => {
      if (!token) return;
      try {
        const response = await onboardingService.completeModule(token, module.key, module.version);
        const completedModule: OnboardingProgressItem = {
          module_key: response.module_key,
          version: response.version,
          completed_at: response.completed_at,
        };
        upsertCompletedModule(completedModule);
        emitOnboardingProgressChanged({ completedModule });
      } catch {
        toast.error('El recorrido terminó, pero no se pudo guardar el progreso.');
      }
    },
    [token, upsertCompletedModule],
  );

  const ensurePlanFeatures = useCallback(async () => {
    if (planRequestRef.current) {
      await planRequestRef.current;
      return;
    }
    if (!token || !userId) return;

    if (userRole !== 'TENANT_ADMIN') {
      planRequestRef.current = Promise.resolve();
      planFeaturesRef.current = {};
      setPlanFeatures({});
      setIsPlanReady(true);
      return;
    }

    planRequestRef.current = billingService
      .getMine(token)
      .then((billing) => {
        const features = billing.subscription?.features_snapshot ?? {};
        planFeaturesRef.current = features;
        setPlanFeatures(features);
      })
      .catch(() => {
        planFeaturesRef.current = {};
        setPlanFeatures({});
      })
      .then(() => {
        setIsPlanReady(true);
      });

    await planRequestRef.current;
  }, [token, userId, userRole]);

  const resolveAvailability = useCallback((module: OnboardingModule): OnboardingAvailability => {
    return getOnboardingModuleAvailability(module.requirement, {
      operatingModel: operatingModelRef.current,
      planFeatures: planFeaturesRef.current,
    });
  }, []);

  const availabilityByModule = useMemo(() => {
    const map = new Map<string, OnboardingAvailability>();
    for (const onboardingModule of modules) {
      map.set(
        onboardingModule.key,
        getOnboardingModuleAvailability(onboardingModule.requirement, {
          operatingModel: tenant?.operating_model ?? null,
          planFeatures,
        }),
      );
    }
    return map;
  }, [modules, planFeatures, tenant?.operating_model]);

  const handleUnavailableModule = useCallback(
    async (module: OnboardingModule, availability: OnboardingAvailability) => {
      const message =
        availability.message ??
        'Esta funcionalidad no está disponible en tu plan o tipo de cuenta actual.';
      toast(message);
      await markModuleCompleted(module);
    },
    [markModuleCompleted],
  );

  const startDriverForModule = useCallback(
    async (module: OnboardingModule) => {
      if (module.requirement) {
        await ensurePlanFeatures();
        const availability = resolveAvailability(module);
        if (!availability.available) {
          await handleUnavailableModule(module, availability);
          return;
        }
      }

      if (!isDesktopViewport()) {
        toast('La guía interactiva está optimizada para escritorio.');
        return;
      }

      const availableSteps = await waitForAvailableTourSteps(module.steps);
      if (availableSteps.length === 0) {
        toast.error('Este recorrido todavía no tiene elementos visibles en la vista actual.');
        return;
      }

      const { driver } = await import('driver.js');
      driverRef.current?.destroy();
      runningModuleRef.current = module;
      setRunningModuleKey(module.key);
      setIsOpen(false);
      let completedByDoneButton = false;

      const instance = driver({
        steps: availableSteps,
        animate: true,
        smoothScroll: true,
        allowClose: true,
        showProgress: true,
        stagePadding: 10,
        stageRadius: 18,
        overlayOpacity: 0.62,
        overlayColor: 'rgba(15, 23, 42, 0.86)',
        popoverClass: 'bukky-tour-popover',
        nextBtnText: 'Siguiente',
        prevBtnText: 'Anterior',
        doneBtnText: 'Completar',
        onDoneClick: (_element, _step, options) => {
          completedByDoneButton = true;
          options.driver.destroy();
        },
        onDestroyed: () => {
          const completedModule = runningModuleRef.current;
          driverRef.current = null;
          runningModuleRef.current = null;
          setRunningModuleKey(null);
          if (completedModule && completedByDoneButton) {
            void markModuleCompleted(completedModule);
          }
        },
      });

      driverRef.current = instance;
      instance.drive();
    },
    [ensurePlanFeatures, handleUnavailableModule, markModuleCompleted, resolveAvailability],
  );

  const openModule = useCallback(
    async (module: OnboardingModule) => {
      if (!token) return;

      if (module.requirement) {
        await ensurePlanFeatures();
        const availability = resolveAvailability(module);
        if (!availability.available) {
          await handleUnavailableModule(module, availability);
          return;
        }
      }

      pendingModuleRef.current = module;

      if (pathnameRef.current !== module.route) {
        router.push(module.route);
        return;
      }

      await startDriverForModule(module);
      pendingModuleRef.current = null;
    },
    [
      ensurePlanFeatures,
      handleUnavailableModule,
      resolveAvailability,
      router,
      startDriverForModule,
      token,
    ],
  );

  const resetProgress = useCallback(async () => {
    if (!token || isResetting) return;
    setIsResetting(true);
    try {
      await onboardingService.resetProgress(token);
      setCompletedModules([]);
      emitOnboardingProgressChanged({ reset: true });
      toast.success('Progreso de la guía reiniciado.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo reiniciar el progreso.';
      toast.error(message);
    } finally {
      setIsResetting(false);
    }
  }, [isResetting, token]);

  useEffect(() => {
    pathnameRef.current = pathname;
    const pendingModule = pendingModuleRef.current;
    if (!pendingModule || pendingModule.route !== pathname) return;

    void (async () => {
      await wait(240);
      await startDriverForModule(pendingModule);
      pendingModuleRef.current = null;
    })();
  }, [pathname, startDriverForModule]);

  useEffect(() => {
    if (!token || !user) {
      setCompletedModules([]);
      setHasLoadedProgress(false);
      return;
    }
    void loadProgress();
  }, [loadProgress, token, user]);

  useEffect(() => {
    autoStartAttemptedRef.current = false;
  }, [user?.id]);

  useEffect(() => {
    operatingModelRef.current = tenant?.operating_model ?? null;
  }, [tenant?.operating_model]);

  useEffect(() => {
    planRequestRef.current = null;
    planFeaturesRef.current = null;
    setPlanFeatures(null);
    setIsPlanReady(false);
    void ensurePlanFeatures();
  }, [ensurePlanFeatures]);

  useEffect(() => {
    if (!token || !user || modules.length === 0 || !hasLoadedProgress) return;
    if (autoStartAttemptedRef.current) return;
    if (!isDesktopViewport()) return;
    if (requiresEntitlement && (!isPlanReady || !isAccessReady)) return;

    if (!consumeOnboardingAutoStart(user.id)) return;
    autoStartAttemptedRef.current = true;

    const firstIncompleteModule = modules.find(
      (module) =>
        !completedKeys.has(getModuleProgressKey(module)) && resolveAvailability(module).available,
    );
    if (!firstIncompleteModule) return;

    void openModule(firstIncompleteModule);
  }, [
    completedKeys,
    hasLoadedProgress,
    isAccessReady,
    isPlanReady,
    modules,
    openModule,
    requiresEntitlement,
    resolveAvailability,
    token,
    user,
  ]);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('bukky-onboarding:open', handleOpen);
    return () => {
      window.removeEventListener('bukky-onboarding:open', handleOpen);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    listRef.current?.scrollTo({ top: 0 });
  }, [isOpen]);

  useEffect(() => {
    return () => {
      driverRef.current?.destroy();
      driverRef.current = null;
    };
  }, []);

  if (!user || modules.length === 0) {
    return null;
  }

  return (
    <>
      <div
        inert={!isOpen}
        className={`fixed inset-0 z-[90] transition ${
          isOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
        aria-hidden={!isOpen}
      >
        <button
          type="button"
          aria-label="Cerrar guía interactiva"
          onClick={() => setIsOpen(false)}
          className={`absolute inset-0 bg-overlay-strong transition-opacity duration-300 ${
            isOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <aside
          className={`absolute right-0 top-0 flex h-full w-full max-w-[390px] flex-col border-l border-inverse-10 bg-[#09111f] text-white shadow-theme-modal-lg transition-transform duration-300 ${
            isOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="border-b border-inverse-10 px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-inverse-10 bg-inverse-10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-inverse-70">
                  <CircleHelp className="h-3.5 w-3.5 text-accent" />
                  Guía interactiva
                </div>
                <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em]">
                  Onboarding por módulos
                </h2>
                <p className="mt-2 text-sm leading-6 text-inverse-70">
                  Abre solo la parte que quieras ver. Cada recorrido explica una zona concreta de
                  Bukky.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-inverse-10 bg-inverse-10 text-inverse-75 hover:bg-inverse-20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 rounded-3xl border border-inverse-10 bg-[#060c17] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">
                    {completedCount} de {modules.length} recorridos completados
                  </p>
                  <p className="mt-1 text-xs text-inverse-60">
                    Los recorridos completados pasan al final de la lista, así el siguiente
                    pendiente queda siempre arriba.
                  </p>
                </div>
                <span className="rounded-full border border-inverse-10 bg-inverse-10 px-2 py-1 text-xs font-bold text-accent">
                  {progressPercent}%
                </span>
              </div>
              <div className="mt-4 h-2 rounded-full bg-inverse-10">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>

          <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {isLoadingProgress ? (
              <div className="flex items-center gap-2 rounded-3xl border border-inverse-10 bg-[#060c17] p-4 text-sm text-inverse-70">
                <LoaderCircle className="h-4 w-4 animate-spin" />
                Cargando progreso...
              </div>
            ) : null}

            {modules.length === 0 ? (
              <div className="rounded-3xl border border-inverse-10 bg-[#060c17] p-4 text-sm text-inverse-70">
                <EmptyIcon className="mb-3 h-5 w-5 text-accent" />
                No hay recorridos configurados para tu perfil.
              </div>
            ) : null}

            {orderedModules.map((module) => {
              const Icon = module.icon;
              const isCompleted = completedKeys.has(getModuleProgressKey(module));
              const isRunning = runningModuleKey === module.key;
              const isCheckingAvailability = Boolean(module.requirement) && !isPlanReady;
              const availability =
                availabilityByModule.get(module.key) ??
                getOnboardingModuleAvailability(module.requirement, {
                  operatingModel: tenant?.operating_model ?? null,
                  planFeatures,
                });
              const isUnavailable = !isCheckingAvailability && !availability.available;

              return (
                <article
                  key={getModuleProgressKey(module)}
                  className="rounded-3xl border border-inverse-10 bg-[#060c17] p-4 shadow-[0_18px_50px_rgba(0,0,0,0.18)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-inverse-50">
                        {module.eyebrow}
                      </p>
                      <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold">
                        <Icon className="h-4 w-4 text-accent" />
                        {module.title}
                      </h3>
                    </div>
                    {isCompleted ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-[11px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Hecho
                      </span>
                    ) : isUnavailable ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-1 text-[11px] font-semibold text-amber-200">
                        <LockKeyhole className="h-3 w-3" />
                        No disponible
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-3 text-sm leading-6 text-inverse-70">{module.description}</p>

                  {isUnavailable ? (
                    <div className="mt-3 rounded-2xl border border-amber-300/20 bg-amber-300/10 p-3 text-xs leading-5 text-amber-100">
                      <p className="flex items-start gap-2">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{availability.message}</span>
                      </p>
                      <Link
                        href={availability.reason === 'ACCOUNT_TYPE' ? '/settings' : '/billing'}
                        className="mt-2 inline-flex font-semibold text-amber-200 underline"
                      >
                        {availability.reason === 'ACCOUNT_TYPE'
                          ? 'Revisar modalidad'
                          : 'Ver planes'}
                      </Link>
                    </div>
                  ) : null}

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {module.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-inverse-10 bg-inverse-10 px-2.5 py-1 text-[11px] text-inverse-70"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p className="text-xs text-inverse-50">{module.durationLabel}</p>
                    <button
                      type="button"
                      disabled={isRunning || isCheckingAvailability}
                      onClick={() => {
                        void openModule(module);
                      }}
                      className="inline-flex items-center gap-2 rounded-2xl bg-accent px-3 py-2 text-xs font-semibold text-accent-text shadow-theme-accent-sm hover:bg-accent-hover disabled:opacity-60"
                    >
                      {isRunning || isCheckingAvailability ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                      ) : isUnavailable ? (
                        <Info className="h-3.5 w-3.5" />
                      ) : isCompleted ? (
                        <RotateCcw className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      {isUnavailable ? 'Ver aviso' : isCompleted ? 'Repetir' : 'Abrir recorrido'}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="border-t border-inverse-10 px-5 py-4">
            <button
              type="button"
              disabled={isResetting}
              onClick={() => {
                void resetProgress();
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-inverse-10 bg-inverse-10 px-4 py-3 text-sm font-semibold text-inverse-80 hover:bg-inverse-20 disabled:opacity-60"
            >
              {isResetting ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="h-4 w-4" />
              )}
              Reiniciar progreso
            </button>
          </div>
        </aside>
      </div>
    </>
  );
}
