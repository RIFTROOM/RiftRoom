import type { Capabilities, TrackMetadata, TrackSource } from '../../domain/track.js';

/** A track as its provider knows it. */
export interface ProviderTrack extends TrackMetadata {
  readonly externalId: string;
}

export interface SearchPage {
  /** Empty — everything the provider offers, in its own order. */
  readonly query: string;
  readonly limit: number;
  /** `nextCursor` of the page before; null — the first page. Throws InvalidCursorError for anything else. */
  readonly cursor: string | null;
}

export interface ProviderPage {
  readonly tracks: readonly ProviderTrack[];
  /** The provider's own text; null — this was the last page. */
  readonly nextCursor: string | null;
}

/** How the browser gets the sound (packages/contracts: PlaybackDescriptor.media). */
export type ResolvedMedia =
  | { readonly kind: 'stream'; readonly url: string; readonly mimeType: string; readonly expiresAt?: number }
  | { readonly kind: 'embed'; readonly embedRef: string };

/**
 * A source of music (ADR-0004 §3). Secrets, licences and provider ids stay behind it: the catalogue stores what it
 * returns, the browser only ever sees RIFTROOM's track id and the resolved media.
 *
 * Adding a provider = an implementation of this port (infrastructure/providers), its registration, and a driver with
 * the same id in the browser's DriverRegistry.
 */
export interface MusicProvider {
  readonly id: string;
  capabilities(): Capabilities;
  search(page: SearchPage): Promise<ProviderPage>;
  /** The still available ones among these, in any order. */
  getTracks(externalIds: readonly string[]): Promise<readonly ProviderTrack[]>;
  /** null — the track is not available (any more). */
  resolvePlayback(source: TrackSource): Promise<ResolvedMedia | null>;
  /** The text of the track as the provider has it: LRC or plain lines; null — none. */
  getLyrics(source: TrackSource): Promise<string | null>;
}

/** Nest token: the providers the configuration activates (`readonly MusicProvider[]`). */
export const MUSIC_PROVIDERS = Symbol('MusicProviders');
