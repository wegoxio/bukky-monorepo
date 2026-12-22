import { describe, expect, it } from 'vitest';
import { getModuleProgressKey, orderModulesByCompletion } from './onboarding-module-order';

type FakeModule = { key: string; version: string };

const createModule = (key: string, version = 'v1'): FakeModule => ({ key, version });

describe('Orden de los módulos de la guía', () => {
  it('deja primero los pendientes y al final los completados', () => {
    const modules = [createModule('a'), createModule('b'), createModule('c'), createModule('d')];

    const ordered = orderModulesByCompletion(
      modules,
      new Set([getModuleProgressKey(createModule('a')), getModuleProgressKey(createModule('c'))]),
    );

    expect(ordered.map((item) => item.key)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('conserva el orden original dentro de cada grupo', () => {
    const modules = [createModule('a'), createModule('b'), createModule('c')];

    const ordered = orderModulesByCompletion(
      modules,
      new Set([getModuleProgressKey(createModule('b'))]),
    );

    expect(ordered.map((item) => item.key)).toEqual(['a', 'c', 'b']);
  });

  it('distingue versiones distintas del mismo módulo', () => {
    const modules = [createModule('a', 'v1'), createModule('a', 'v2')];

    const ordered = orderModulesByCompletion(
      modules,
      new Set([getModuleProgressKey(createModule('a', 'v1'))]),
    );

    expect(ordered.map((item) => `${item.key}:${item.version}`)).toEqual(['a:v2', 'a:v1']);
  });

  it('mantiene la lista intacta cuando no hay módulos completados', () => {
    const modules = [createModule('a'), createModule('b')];

    expect(orderModulesByCompletion(modules, new Set()).map((item) => item.key)).toEqual([
      'a',
      'b',
    ]);
  });

  it('deja la lista intacta cuando todos están completados', () => {
    const modules = [createModule('a'), createModule('b')];

    const ordered = orderModulesByCompletion(
      modules,
      new Set([getModuleProgressKey(createModule('a')), getModuleProgressKey(createModule('b'))]),
    );

    expect(ordered.map((item) => item.key)).toEqual(['a', 'b']);
  });
});
