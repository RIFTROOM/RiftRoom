import type { RightsStatement } from '../../domain/rights.js';
import type { ProviderPage, ProviderTrack, SearchPage } from './music-provider.port.js';

/** The file behind a track of the local library. */
export interface LocalAudioFile {
  readonly storageKey: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256: string;
}

export interface LocalAudioEntry extends LocalAudioFile {
  readonly track: ProviderTrack & { readonly durationMs: number };
  readonly rights: RightsStatement;
  readonly importedAt: Date;
  /** Key of the picture in the storage; its hash is the track's `coverVersion`. */
  readonly coverKey: string | null;
  /** As written in the file (domain/lyrics.ts reads it). */
  readonly lyrics: string | null;
}

/** RIFTROOM's own audio library (music.local_audio_tracks): what the `local-audio` provider offers. */
export interface LocalAudioLibrary {
  /** Inserts or replaces the entry with this external id and makes it available; the first import time is kept. */
  save(entry: LocalAudioEntry): Promise<'created' | 'updated'>;
  /** Takes an available track out of the library; false — there is none. */
  withdraw(externalId: string, at: Date): Promise<boolean>;
  /** When the track was withdrawn; null — it is available or unknown. */
  withdrawnAt(externalId: string): Promise<Date | null>;
  /** Available tracks matching every word of the query, by title; withdrawn ones never. */
  search(page: SearchPage): Promise<ProviderPage>;
  findTracks(externalIds: readonly string[]): Promise<ProviderTrack[]>;
  /** null — unknown or withdrawn. */
  findFile(externalId: string): Promise<LocalAudioFile | null>;
  /** The storage key of the cover; null — none, unknown or withdrawn. */
  findCover(externalId: string): Promise<string | null>;
  /** null — none, unknown or withdrawn. */
  findLyrics(externalId: string): Promise<string | null>;
}

export const LOCAL_AUDIO_LIBRARY = Symbol('LocalAudioLibrary');
/** How much of the picture's hash names its version: enough to tell two covers of one track apart. */
export const COVER_VERSION_LENGTH = 16;
/** The provider id of the local library. */
export const LOCAL_AUDIO = 'local-audio';
