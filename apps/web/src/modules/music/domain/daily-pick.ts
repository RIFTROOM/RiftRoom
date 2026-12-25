/**
 * The same few entries for the whole day and other ones tomorrow, without a server: a shuffle seeded by the date.
 * `day` — any text that names the day, "2026-12-25".
 */
export function dailyPick<T>(items: readonly T[], count: number, day: string): T[] {
  let seed = 2_166_136_261;
  for (const char of day) seed = Math.imul(seed ^ char.charCodeAt(0), 16_777_619);
  const rest = [...items];
  const picked: T[] = [];
  while (picked.length < count && rest.length > 0) {
    seed = Math.imul(seed ^ (seed >>> 15), 2_246_822_519);
    seed ^= seed >>> 13;
    picked.push(...rest.splice((seed >>> 0) % rest.length, 1));
  }
  return picked;
}
