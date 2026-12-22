import { describe, expect, it } from 'vitest';
import {
  detectResidenceCountryIso2,
  resolveCountryIso2ByLocale,
  resolveCountryIso2ByTimezone,
} from './residence-country';
import {
  findCountryIso2ByName,
  getCountryMapCenter,
  hasCountryIso2,
} from '../constants/country-centers';

describe('País de residencia para el mapa de dirección', () => {
  it('deduce el país desde la zona horaria del dispositivo', () => {
    expect(resolveCountryIso2ByTimezone('America/Caracas')).toBe('VE');
    expect(resolveCountryIso2ByTimezone('Europe/Madrid')).toBe('ES');
    expect(resolveCountryIso2ByTimezone('America/Mexico_City')).toBe('MX');
    expect(resolveCountryIso2ByTimezone('America/Bogota')).toBe('CO');
    expect(resolveCountryIso2ByTimezone('America/Argentina/Buenos_Aires')).toBe('AR');
  });

  it('deduce el país desde el locale del navegador', () => {
    expect(resolveCountryIso2ByLocale('es-VE')).toBe('VE');
    expect(resolveCountryIso2ByLocale('es-CO')).toBe('CO');
    expect(resolveCountryIso2ByLocale('en-GB')).toBe('GB');
  });

  it('descarta locales y zonas horarias sin país conocido', () => {
    expect(resolveCountryIso2ByLocale('es-419')).toBeNull();
    expect(resolveCountryIso2ByLocale('')).toBeNull();
    expect(resolveCountryIso2ByTimezone('UTC')).toBeNull();
    expect(resolveCountryIso2ByTimezone('Etc/GMT+5')).toBeNull();
    expect(resolveCountryIso2ByTimezone('America/Port-au-Prince')).toBe('HT');
  });

  it('usa Madrid (España) como respaldo cuando no se puede deducir el país', () => {
    expect(detectResidenceCountryIso2()).toBeTruthy();
    expect(hasCountryIso2('ES')).toBe(true);
    expect(getCountryMapCenter('ES').label).toBe('España');
    expect(getCountryMapCenter('ES').latitude).toBeCloseTo(40.4168, 4);
    expect(getCountryMapCenter('ES').longitude).toBeCloseTo(-3.7038, 4);
  });

  it('cae en Madrid cuando el país no existe en el catálogo', () => {
    expect(getCountryMapCenter('ZZ').iso2).toBe('ES');
    expect(findCountryIso2ByName('Venezuela')).toBe('VE');
    expect(findCountryIso2ByName('Colombia')).toBe('CO');
    expect(findCountryIso2ByName('País desconocido')).toBeNull();
  });

  it('centra cada país en su centro geográfico y no en España', () => {
    expect(getCountryMapCenter('VE').latitude).not.toBeCloseTo(40.4168, 3);
    expect(getCountryMapCenter('VE').longitude).not.toBeCloseTo(-3.7038, 3);
  });
});
