/** Lower-case, strip accents and punctuation, collapse whitespace. */
export function normalizeKey(value: string | undefined | null): string | undefined {
  if (value == null) return undefined;
  const key = value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return key.length > 0 ? key : undefined;
}

export function tokenize(value: string | undefined): string[] {
  const key = normalizeKey(value);
  return key ? key.split(" ") : [];
}

/** True if `haystack` contains `needle` as a phrase (normalized). */
export function containsPhrase(haystack: string | undefined, needle: string): boolean {
  const h = normalizeKey(haystack);
  const n = normalizeKey(needle);
  if (!h || !n) return false;
  return ` ${h} `.includes(` ${n} `);
}

export function equalsLoose(a: string | undefined, b: string | undefined): boolean {
  const ka = normalizeKey(a);
  return ka !== undefined && ka === normalizeKey(b);
}

export function titleCase(value: string): string {
  return value.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function plural(n: number, word: string, pluralWord = `${word}s`): string {
  return `${n} ${n === 1 ? word : pluralWord}`;
}
