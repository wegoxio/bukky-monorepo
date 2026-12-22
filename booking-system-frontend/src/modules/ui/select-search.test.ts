import { describe, expect, it } from 'vitest';
import options from './currency-options.json';
import { filterByQuery, matchesSearchTokens, normalizeSearchText } from './select-search';

const currencyText = (option: (typeof options)[number]) =>
  `${option.value} ${option.label} ${option.initials ?? ''}`;

const find = (query: string) => filterByQuery(options, query, currencyText);

describe('Buscador de selectores', () => {
  it('normaliza mayúsculas y acentos', () => {
    expect(normalizeSearchText('Bolívar')).toBe('bolivar');
    expect(normalizeSearchText('  USD  ')).toBe('usd');
  });

  it('descarta la puntuación y las letras repetidas de la búsqueda', () => {
    expect(normalizeSearchText('d[oó]lar estadounidense')).toBe('dolar estadounidense');
    expect(normalizeSearchText('USD, dólar')).toBe('usd dolar');
    expect(normalizeSearchText('doolar')).toBe('dolar');
  });

  it('encuentra la moneda aunque la búsqueda traiga caracteres de más', () => {
    expect(find('d[oó]lar estadounidense').map((o) => o.value)).toContain('USD');
    expect(find('doolar estadounidense').map((o) => o.value)).toContain('USD');
    expect(find('USD, dólar').map((o) => o.value)).toContain('USD');
    expect(find('bolívar (VES)').map((o) => o.value)).toContain('VES');
  });

  it('devuelve todo el catálogo cuando no hay búsqueda', () => {
    expect(find('')).toHaveLength(options.length);
    expect(find('   ')).toHaveLength(options.length);
  });

  it('encuentra la moneda por código', () => {
    expect(find('ves').map((o) => o.value)).toContain('VES');
    expect(find('usd').map((o) => o.value)).toContain('USD');
  });

  it('encuentra la moneda por nombre con o sin tilde', () => {
    expect(find('bolivar').map((o) => o.value)).toContain('VES');
    expect(find('dolar estadounidense').map((o) => o.value)).toContain('USD');
    expect(find('euro').map((o) => o.value)).toContain('EUR');
  });

  it('exige que todas las palabras coincidan', () => {
    const results = find('bolivar venezolano').map((o) => o.value);
    expect(results).toContain('VES');
    expect(results).not.toContain('USD');
  });

  it('devuelve una lista vacía cuando no hay coincidencias', () => {
    expect(find('moneda que no existe')).toEqual([]);
    expect(matchesSearchTokens('USD · dólar estadounidense', ['xyz'])).toBe(false);
    expect(matchesSearchTokens('USD · dólar estadounidense', [])).toBe(true);
  });
});
