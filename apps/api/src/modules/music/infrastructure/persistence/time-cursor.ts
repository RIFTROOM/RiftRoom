import { decodeCursor, encodeCursor, InvalidCursorError, keyOf } from '../../domain/cursor.js';
import { isUuid } from './uuid.js';

/** Where a list of tracks ordered by time (newest first, then track id) goes on. */
export interface TimeKey {
  readonly at: Date;
  readonly trackId: string;
}

export function readTimeCursor(cursor: string): TimeKey {
  const [time, trackId] = keyOf(decodeCursor(cursor), 2) as [string, string];
  const at = new Date(time);
  if (Number.isNaN(at.getTime()) || !isUuid(trackId)) throw new InvalidCursorError();
  return { at, trackId };
}

/** Cuts `limit + 1` read rows to a page. */
export function timePage(rows: readonly TimeKey[], limit: number): { trackIds: string[]; nextCursor: string | null } {
  const page = rows.slice(0, limit);
  const last = rows.length > limit ? page.at(-1) : undefined;
  return { trackIds: page.map(({ trackId }) => trackId), nextCursor: last ? encodeCursor([last.at.toISOString(), last.trackId]) : null };
}
