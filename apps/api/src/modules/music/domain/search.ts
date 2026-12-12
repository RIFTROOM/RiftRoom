/*
 * Text search of RIFTROOM's own library: every word of the query must occur in the title, the artists or the album —
 * in any order, whatever the letter case, width or accents. Ukrainian "й" and "ї" are kept apart from "и" and "і".
 */

/** Combining marks that make a different Ukrainian letter: breve (й) and diaeresis (ї). */
const OTHER_MARKS = /(?![̆̈])\p{M}/gu;

export function normalizeSearchText(text: string): string {
  return text.normalize('NFKD').replace(OTHER_MARKS, '').normalize('NFC').toLowerCase().replace(/[’ʼ`´]/g, "'").replace(/\s+/g, ' ').trim();
}

/** The words to look for; an empty query has none (it lists everything). At most 8 — the rest adds nothing. */
export function searchTerms(query: string): string[] {
  const text = normalizeSearchText(query);
  return text === '' ? [] : [...new Set(text.split(' '))].slice(0, 8);
}

export function searchTextOf({ title, artists, album }: { title: string; artists: readonly string[]; album: string | null }): string {
  return normalizeSearchText([title, ...artists, album ?? ''].join(' '));
}
