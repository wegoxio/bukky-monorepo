import type { OperatingModel } from '@/types/tenant.types';

export type OnboardingAvailabilityReason = 'AVAILABLE' | 'PLAN_FEATURE' | 'ACCOUNT_TYPE';

export type OnboardingAvailability = {
  available: boolean;
  reason: OnboardingAvailabilityReason;
  message: string | null;
};

export type OnboardingAvailabilityContext = {
  operatingModel: OperatingModel | null;
  planFeatures: Record<string, boolean | number> | null;
};

export type OnboardingModuleRequirement = {
  /** Característica del plan que habilita el recorrido (features_snapshot). */
  planFeature?: string;
  /** Modalidades de cuenta donde el recorrido no aplica. */
  excludedOperatingModels?: OperatingModel[];
  messages?: {
    planFeature?: string;
    accountType?: string;
  };
};

const AVAILABLE: OnboardingAvailability = {
  available: true,
  reason: 'AVAILABLE',
  message: null,
};

/**
 * Determina si un recorrido aplica al negocio actual.
 * `planFeatures` en null significa "aún no sabemos": el módulo se trata como
 * disponible para no bloquear el recorrido por una comprobación pendiente.
 */
export function getOnboardingModuleAvailability(
  requirement: OnboardingModuleRequirement | undefined,
  context: OnboardingAvailabilityContext,
): OnboardingAvailability {
  if (!requirement) return AVAILABLE;

  const operatingModel = context.operatingModel;
  if (operatingModel && requirement.excludedOperatingModels?.includes(operatingModel)) {
    return {
      available: false,
      reason: 'ACCOUNT_TYPE',
      message:
        requirement.messages?.accountType ??
        'Esta funcionalidad no está disponible en el tipo de cuenta actual.',
    };
  }

  const planFeature = requirement.planFeature;
  if (planFeature) {
    const features = context.planFeatures;
    if (features && !features[planFeature]) {
      return {
        available: false,
        reason: 'PLAN_FEATURE',
        message:
          requirement.messages?.planFeature ??
          'Esta funcionalidad no está incluida en tu plan actual.',
      };
    }
  }

  return AVAILABLE;
}
