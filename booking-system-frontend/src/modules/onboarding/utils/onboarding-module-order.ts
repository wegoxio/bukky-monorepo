import type { OnboardingModule } from '@/modules/onboarding/config/onboarding-modules';

export type OnboardingModuleLike = Pick<OnboardingModule, 'key' | 'version'>;

export function getModuleProgressKey(module: OnboardingModuleLike): string {
  return `${module.key}:${module.version}`;
}

/**
 * Ordena los recorridos de la guía dejando primero los pendientes y al final
 * los ya completados, conservando el orden original dentro de cada grupo.
 * Así el siguiente módulo por completar queda siempre arriba de la lista.
 */
export function orderModulesByCompletion<T extends OnboardingModuleLike>(
  modules: T[],
  completedKeys: ReadonlySet<string>,
): T[] {
  const pending: T[] = [];
  const completed: T[] = [];

  modules.forEach((module) => {
    if (completedKeys.has(getModuleProgressKey(module))) {
      completed.push(module);
    } else {
      pending.push(module);
    }
  });

  return [...pending, ...completed];
}
