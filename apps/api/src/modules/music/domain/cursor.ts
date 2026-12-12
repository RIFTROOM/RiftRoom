/*
 * Page cursors (SECURITY §6: no offsets — a track added or a like removed between two pages would shift them). A cursor
 * says after which row the next page starts. It is opaque to the client but not secret: it holds only what the page
 * already showed, and whatever comes back is checked like any other input.
 */
export class InvalidCursorError extends Error {
  override readonly name = 'InvalidCursorError';
}

export const encodeCursor = (value: unknown): string => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

export function decodeCursor(cursor: string): unknown {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidCursorError();
  }
}

/** The sort key of the last row: exactly this many strings. */
export function keyOf(value: unknown, length: number): string[] {
  if (!Array.isArray(value) || value.length !== length || !value.every((part) => typeof part === 'string' && !part.includes('\0'))) throw new InvalidCursorError();
  return value as string[];
}
