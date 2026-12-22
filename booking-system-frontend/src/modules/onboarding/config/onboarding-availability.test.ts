import { describe, expect, it } from 'vitest';
import {
  getOnboardingModuleAvailability,
  type OnboardingModuleRequirement,
} from './onboarding-availability';
import { ONBOARDING_MODULES } from './onboarding-modules';

const REPORTS_REQUIREMENT: OnboardingModuleRequirement = {
  planFeature: 'advanced_reports',
  excludedOperatingModels: ['SOLO_PROVIDER'],
  messages: {
    planFeature: 'Los reportes avanzados no están incluidos en tu plan actual.',
    accountType: 'Los reportes avanzados no están disponibles en cuentas individuales.',
  },
};

describe('Disponibilidad de los recorridos', () => {
  it('deja disponibles los recorridos sin requisitos', () => {
    const availability = getOnboardingModuleAvailability(undefined, {
      operatingModel: 'SOLO_PROVIDER',
      planFeatures: {},
    });

    expect(availability.available).toBe(true);
    expect(availability.reason).toBe('AVAILABLE');
    expect(availability.message).toBeNull();
  });

  it('habilita reportes cuando el plan incluye analítica y la cuenta es de equipo', () => {
    const availability = getOnboardingModuleAvailability(REPORTS_REQUIREMENT, {
      operatingModel: 'TEAM',
      planFeatures: { advanced_reports: true, excel_exports: true },
    });

    expect(availability.available).toBe(true);
    expect(availability.reason).toBe('AVAILABLE');
  });

  it('bloquea reportes cuando el plan no incluye analítica', () => {
    const availability = getOnboardingModuleAvailability(REPORTS_REQUIREMENT, {
      operatingModel: 'TEAM',
      planFeatures: { advanced_reports: false },
    });

    expect(availability.available).toBe(false);
    expect(availability.reason).toBe('PLAN_FEATURE');
    expect(availability.message).toContain('plan actual');
  });

  it('bloquea reportes en cuentas individuales aunque el plan los incluya', () => {
    const availability = getOnboardingModuleAvailability(REPORTS_REQUIREMENT, {
      operatingModel: 'SOLO_PROVIDER',
      planFeatures: { advanced_reports: true },
    });

    expect(availability.available).toBe(false);
    expect(availability.reason).toBe('ACCOUNT_TYPE');
    expect(availability.message).toContain('individuales');
  });

  it('no bloquea mientras se desconoce el plan del negocio', () => {
    const availability = getOnboardingModuleAvailability(REPORTS_REQUIREMENT, {
      operatingModel: 'TEAM',
      planFeatures: null,
    });

    expect(availability.available).toBe(true);
  });

  it('exige analítica solo en el recorrido de reportes del negocio', () => {
    const reportsModule = ONBOARDING_MODULES.find((module) => module.key === 'tenant-reports');
    expect(reportsModule?.requirement?.planFeature).toBe('advanced_reports');
    expect(reportsModule?.requirement?.excludedOperatingModels).toEqual(['SOLO_PROVIDER']);

    const otherTenantModules = ONBOARDING_MODULES.filter(
      (module) => module.role === 'TENANT_ADMIN' && module.key !== 'tenant-reports',
    );
    expect(otherTenantModules.every((module) => !module.requirement)).toBe(true);
  });
});
