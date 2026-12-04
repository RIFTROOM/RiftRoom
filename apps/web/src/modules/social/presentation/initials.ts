/** "Марія Шевчук" → "МШ" (avatar fallback). */
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toLocaleUpperCase('uk') ?? '')
    .join('');
