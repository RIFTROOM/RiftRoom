import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/unit-of-work.js';
import { LYRICS_MAX_LENGTH, parseLyrics } from '../domain/lyrics.js';
import { rightsProblems, TrackRefusedError, type RightsStatement } from '../domain/rights.js';
import { AUDIO_INSPECTOR, type AudioInspector } from './ports/audio-inspector.port.js';
import { AUDIO_STORAGE, type AudioStorage } from './ports/audio-storage.port.js';
import { COVER_INSPECTOR, type CoverInspector } from './ports/cover-inspector.port.js';
import { COVER_VERSION_LENGTH, LOCAL_AUDIO, LOCAL_AUDIO_LIBRARY, type LocalAudioLibrary } from './ports/local-audio-library.port.js';
import { TRACK_REPOSITORY, type TrackRepository } from './ports/track-repository.port.js';

/** One track of an import manifest, already validated in form, with its file. */
export interface LocalAudioImport {
  /** Stable slug: importing it again updates the same track (likes and links stay). */
  readonly externalId: string;
  readonly title: string;
  readonly artists: readonly string[];
  readonly album: string | null;
  readonly genre: string | null;
  /** It covers the audio, the picture and the text alike. */
  readonly rights: RightsStatement;
  readonly bytes: Uint8Array;
  /** The picture; null — none. */
  readonly cover: Uint8Array | null;
  /** LRC or plain lines; null — none. */
  readonly lyrics: string | null;
}

/** A cover is shown up to 540 CSS px wide and is loaded with every list: large enough, never a photo original. */
const COVER_MAX_BYTES = 5 * 1024 * 1024;
const COVER_SIDE = { min: 200, max: 4000 } as const;

export interface ImportedTrack {
  readonly externalId: string;
  readonly trackId: string;
  readonly outcome: 'created' | 'updated';
  readonly durationMs: number;
}

/**
 * Puts an approved track into RIFTROOM's own library (Stage 8.1): checks its rights statement, reads what the file
 * really is, stores the bytes by their hash and writes the library entry with its catalogue track in one transaction.
 * Repeatable: the same input changes nothing; the bytes are stored before the rows, so no row points to a missing file.
 */
@Injectable()
export class ImportLocalAudio {
  constructor(
    @Inject(AUDIO_INSPECTOR) private readonly inspector: AudioInspector,
    @Inject(COVER_INSPECTOR) private readonly covers: CoverInspector,
    @Inject(AUDIO_STORAGE) private readonly storage: AudioStorage,
    @Inject(LOCAL_AUDIO_LIBRARY) private readonly library: LocalAudioLibrary,
    @Inject(TRACK_REPOSITORY) private readonly tracks: TrackRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** What would stop the import; nothing is written. */
  async check({ externalId, rights, bytes, cover, lyrics }: Pick<LocalAudioImport, 'externalId' | 'rights' | 'bytes' | 'cover' | 'lyrics'>): Promise<string[]> {
    const problems = rightsProblems(rights, this.clock.now());
    const withdrawnAt = await this.library.withdrawnAt(externalId);
    if (withdrawnAt !== null && Date.parse(rights.approval.approvedAt) <= withdrawnAt.getTime()) {
      problems.push(`the track was withdrawn on ${withdrawnAt.toISOString()}: bringing it back needs a newer approval`);
    }
    if (this.inspector.inspect(bytes) === null) problems.push('the file is not a readable WAV, MP3, FLAC, Ogg or M4A audio file');
    if (cover !== null) problems.push(...this.coverProblems(cover));
    if (lyrics !== null && lyrics.length > LYRICS_MAX_LENGTH) problems.push(`the text is longer than ${LYRICS_MAX_LENGTH} characters`);
    else if (lyrics !== null && parseLyrics(lyrics) === null) problems.push('the text file has no lines');
    return problems;
  }

  private coverProblems(cover: Uint8Array): string[] {
    if (cover.byteLength > COVER_MAX_BYTES) return ['the cover is larger than 5 MB'];
    const picture = this.covers.inspect(cover);
    if (picture === null) return ['the cover is not a readable JPEG, PNG or WebP picture'];
    const sides = [picture.width, picture.height];
    return sides.every((side) => side >= COVER_SIDE.min && side <= COVER_SIDE.max) ? [] : [`the cover must be ${COVER_SIDE.min}–${COVER_SIDE.max} pixels on each side`];
  }

  /** Throws TrackRefusedError when `check` finds a problem. */
  async import(input: LocalAudioImport): Promise<ImportedTrack> {
    const problems = await this.check(input);
    const audio = this.inspector.inspect(input.bytes);
    if (problems.length > 0 || audio === null) throw new TrackRefusedError(input.externalId, problems);
    const { externalId, title, artists, album, genre, rights, bytes, lyrics } = input;
    const storageKey = `audio/${audio.sha256.slice(0, 2)}/${audio.sha256}.${audio.extension}`;
    await this.storage.put(storageKey, bytes);
    const picture = input.cover === null ? null : this.covers.inspect(input.cover);
    const coverKey = picture && `covers/${picture.sha256.slice(0, 2)}/${picture.sha256}.${picture.extension}`;
    if (coverKey !== null && input.cover !== null) await this.storage.put(coverKey, input.cover);
    const track = {
      externalId,
      title,
      artists,
      album,
      genre,
      durationMs: audio.durationMs,
      attribution: rights.rights.attribution,
      coverVersion: picture && picture.sha256.slice(0, COVER_VERSION_LENGTH),
      hasLyrics: lyrics !== null,
    };
    return this.unitOfWork.run(async () => {
      const outcome = await this.library.save({
        track,
        storageKey,
        mimeType: audio.mimeType,
        byteSize: bytes.byteLength,
        sha256: audio.sha256,
        rights,
        importedAt: this.clock.now(),
        coverKey,
        lyrics,
      });
      const [stored] = await this.tracks.upsertFromProvider(LOCAL_AUDIO, [track]);
      return { externalId, trackId: stored!.id, outcome, durationMs: audio.durationMs };
    });
  }

  /**
   * The permission ended: from now on the track is neither listed nor playable (a running playback ends with its next
   * request). The row stays as evidence. false — there is no such available track.
   */
  withdraw(externalId: string): Promise<boolean> {
    return this.library.withdraw(externalId, this.clock.now());
  }
}
