import { fail, ok, type Result } from './result';

/*
 * A track as the Music module knows it — the catalogue's view, not the player's: no URLs, no
 * provider ids, no audio (ADR-0004 §2: the rest of the app refers to tracks only by Track.id).
 */
export type TrackId = string & { readonly __brand: 'TrackId' };

/** Opaque id: validated once at the boundary (adapter), never free text or personal data. */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function trackId(raw: string): Result<TrackId, 'invalid-track-id'> {
  return ID.test(raw) ? ok(raw as TrackId) : fail('invalid-track-id');
}

export interface Track {
  readonly id: TrackId;
  readonly title: string;
  /** At least one; in display order. */
  readonly artists: readonly string[];
  /** `null` when the duration is not known (ADR-0004: `durationMs: number | null`). */
  readonly durationMs: number | null;
  readonly album?: string;
  readonly genre?: string;
  /** The cover picture; absent — there is none. */
  readonly coverUrl?: string;
  /** There is a text to ask for. */
  readonly hasLyrics?: true;
  /** The credit line the licence asks to show; absent — none is needed. */
  readonly attribution?: string;
}

export interface TrackInput {
  readonly id: string;
  readonly title: string;
  readonly artists: readonly string[];
  readonly durationMs: number | null;
  readonly album?: string | null;
  readonly genre?: string | null;
  readonly coverUrl?: string | null;
  readonly hasLyrics?: boolean;
  readonly attribution?: string | null;
}

export type TrackError = 'invalid-track-id' | 'empty-title' | 'no-artists' | 'invalid-duration';

/** Validates raw catalogue data (from an adapter) into a Track. */
export function createTrack(input: TrackInput): Result<Track, TrackError> {
  const id = trackId(input.id);
  if (!id.ok) return id;
  const title = input.title.trim();
  if (title === '') return fail('empty-title');
  const artists = input.artists.map((artist) => artist.trim()).filter((artist) => artist !== '');
  if (artists.length === 0) return fail('no-artists');
  const { durationMs } = input;
  if (durationMs !== null && (!Number.isInteger(durationMs) || durationMs <= 0)) return fail('invalid-duration');
  const [album, genre, coverUrl, attribution] = [input.album, input.genre, input.coverUrl, input.attribution].map((text) => text?.trim());
  return ok({
    id: id.value,
    title,
    artists,
    durationMs,
    ...(album && { album }),
    ...(genre && { genre }),
    ...(coverUrl && { coverUrl }),
    ...(input.hasLyrics && { hasLyrics: true }),
    ...(attribution && { attribution }),
  });
}
