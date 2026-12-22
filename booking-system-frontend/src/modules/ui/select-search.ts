/**
 * Búsqueda tolerante a acentos, mayúsculas, puntuación y letras repetidas para
 * selectores con catálogo largo. Se usa para que el usuario encuentre la moneda
 * por código, por nombre o por símbolo sin depender del idioma de la etiqueta.
 *
 * La puntuación se descarta porque el usuario la escribe o la pega al copiar el
 * nombre desde otra fuente ("d[oó]lar estadounidense", "USD, dólar", "bolívar (VES)")
 * y no debe quedar sin resultados por un carácter de más.
 */
export function normalizeSearchText(value: string): string {
  return collapseRepeatedLetters(
    value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

/**
 * Colapsa las letras repetidas de forma consecutiva. Al teclear rápido o en una
 * pantalla táctil es fácil duplicar una tecla ("doolar" en vez de "dolar") y la
 * búsqueda no debe quedar sin resultados por ello. Los dígitos se respetan: en
 * un catálogo pueden ser parte del identificador de la opción.
 */
function collapseRepeatedLetters(value: string): string {
  return value.replace(/(\p{L})\1+/gu, '$1');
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
