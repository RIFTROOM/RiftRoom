/*
 * The catalogue's view of a track (ADR-0004 §2): what it is called and how long it is — no URL, no storage location,
 * no audio. The rest of RIFTROOM refers to a track only by `Track.id`.
 */
export interface TrackMetadata {
  readonly title: string;
  /** At least one, in display order. */
  readonly artists: readonly string[];
  readonly album: string | null;
  /** null when the provider does not know it. */
  readonly durationMs: number | null;
  /** The credit line the licence asks to show. */
  readonly attribution: string | null;
  readonly genre: string | null;
  /** Changes with the cover picture; null — there is none. */
  readonly coverVersion: string | null;
  readonly hasLyrics: boolean;
}

export interface Track extends TrackMetadata {
  readonly id: string;
}

/** Which provider plays a track, and what the provider calls it. */
export interface TrackSource {
  readonly trackId: string;
  readonly provider: string;
  readonly externalId: string;
}

/** What a provider can do (packages/contracts: ProviderCapabilities). */
export interface Capabilities {
  readonly play: boolean;
  readonly pause: boolean;
  readonly seek: boolean;
  readonly positionReadable: boolean;
  readonly durationKnown: boolean;
  readonly rateAdjustable: boolean;
  readonly sync: 'precise' | 'coarse' | 'none';
  readonly requiresUserAccount: boolean;
  readonly backgroundPlayback: boolean;
}

/** An unknown track, or one nobody may play any more — one answer for both. */
export class TrackNotFoundError extends Error {
  override readonly name = 'TrackNotFoundError';

  constructor() {
    super('The track does not exist or is not available');
  }
}
