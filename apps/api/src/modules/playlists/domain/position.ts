/*
 * Fractional indexing (ARCHITECTURE §5.5): a track's place in a playlist is a text between the texts of its neighbours,
 * so moving one track writes one row. The digits are in byte order, which is how PostgreSQL (`COLLATE "C"`) and
 * JavaScript both compare them. A position never ends with "0": there would be no room before it.
 */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const MIDDLE = 'V';
const LAST = 'z';

/** A position after `before` and ahead of `after`; null — nothing on that side. */
export function positionBetween(before: string | null, after: string | null): string {
  if (before !== null && after !== null && before >= after) throw new RangeError('The neighbours are out of order');
  return after === null ? positionAfter(before) : midpoint(before ?? '', after);
}

/** Appending is the usual case: it counts up instead of halving what is left, so positions stay short. */
function positionAfter(before: string | null): string {
  if (before === null) return MIDDLE;
  const at = [...before].findIndex((digit) => digit !== LAST);
  return at === -1 ? before + MIDDLE : before.slice(0, at) + DIGITS[DIGITS.indexOf(before[at]!) + 1]!;
}

function midpoint(before: string, after: string | null): string {
  if (after !== null) {
    let common = 0;
    while (common < after.length && (before[common] ?? '0') === after[common]) common += 1;
    if (common > 0) return after.slice(0, common) + midpoint(before.slice(common), after.slice(common));
  }
  const low = before === '' ? 0 : DIGITS.indexOf(before[0]!);
  const high = after === null ? DIGITS.length : DIGITS.indexOf(after[0]!);
  if (high - low > 1) return DIGITS[Math.round((low + high) / 2)]!;
  // Neighbouring digits: a shorter `after` is itself a place in between, otherwise go one digit deeper.
  if (after !== null && after.length > 1) return after[0]!;
  return DIGITS[low]! + midpoint(before.slice(1), null);
}
