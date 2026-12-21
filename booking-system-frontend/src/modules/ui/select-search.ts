/**
 * Búsqueda tolerante a acentos y mayúsculas para selectores con catálogo largo.
 * Se usa para que el usuario encuentre la moneda por código, por nombre o por
 * símbolo sin depender del idioma de la etiqueta.
 */
export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function splitSearchTokens(query: string): string[] {
  return normalizeSearchText(query)
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

/**
 * Cada palabra buscada debe aparecer en el texto de la opción. Así "dolar
 * bolivar" encuentra "VES · bolívar venezolano" sin exigir el orden exacto.
 */
export function matchesSearchTokens(haystack: string, tokens: string[]): boolean {
  if (!tokens.length) return true;
  const normalizedHaystack = normalizeSearchText(haystack);
  return tokens.every((token) => normalizedHaystack.includes(token));
}

export function filterByQuery<T>(items: T[], query: string, getText: (item: T) => string): T[] {
  const tokens = splitSearchTokens(query);
  if (!tokens.length) return items;
  return items.filter((item) => matchesSearchTokens(getText(item), tokens));
}
