import { Inject, Injectable } from '@nestjs/common';
import { TrackNotFoundError } from '../domain/track.js';
import { AUDIO_STORAGE, type AudioStorage, type AudioStream } from './ports/audio-storage.port.js';
import { LOCAL_AUDIO, LOCAL_AUDIO_LIBRARY, type LocalAudioLibrary } from './ports/local-audio-library.port.js';
import { TRACK_REPOSITORY, type TrackRepository } from './ports/track-repository.port.js';
import { ProviderRegistry } from './provider-registry.js';

export interface DeliverableAudio {
  readonly mimeType: string;
  readonly size: number;
  /** Strong validator: the hash of the bytes. */
  readonly etag: string;
  open(range?: { readonly start: number; readonly end: number }): Promise<AudioStream>;
}

const COVER_TYPES: Readonly<Record<string, string>> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const COVER_KEY = /^covers\/[0-9a-f]{2}\/([0-9a-f]{64})\.(jpg|png|webp)$/;

/** The bytes of a local-audio track and its cover for their endpoints. Availability is checked on every request. */
@Injectable()
export class LocalAudioDelivery {
  constructor(
    @Inject(ProviderRegistry) private readonly providers: ProviderRegistry,
    @Inject(TRACK_REPOSITORY) private readonly tracks: TrackRepository,
    @Inject(LOCAL_AUDIO_LIBRARY) private readonly library: LocalAudioLibrary,
    @Inject(AUDIO_STORAGE) private readonly storage: AudioStorage,
  ) {}

  /** Throws TrackNotFoundError for a track that is unknown, withdrawn, not local or whose file is gone. */
  async find(trackId: string): Promise<DeliverableAudio> {
    const externalId = await this.externalIdOf(trackId);
    const file = externalId === null ? null : await this.library.findFile(externalId);
    const object = file && (await this.storage.stat(file.storageKey));
    // A size that differs from the imported one means a damaged object: not served.
    if (!file || object?.size !== file.byteSize) throw new TrackNotFoundError();
    return {
      mimeType: file.mimeType,
      size: file.byteSize,
      etag: `"${file.sha256}"`,
      open: (range) => this.storage.read(file.storageKey, range),
    };
  }

  /** Throws TrackNotFoundError when there is no such track or it has no cover. */
  async findCover(trackId: string): Promise<DeliverableAudio> {
    const externalId = await this.externalIdOf(trackId);
    const key = externalId === null ? null : await this.library.findCover(externalId);
    const [, sha256, extension] = COVER_KEY.exec(key ?? '') ?? [];
    const mimeType = COVER_TYPES[extension ?? ''];
    const object = key === null ? null : await this.storage.stat(key);
    if (key === null || object === null || mimeType === undefined) throw new TrackNotFoundError();
    return { mimeType, size: object.size, etag: `"${sha256}"`, open: () => this.storage.read(key) };
  }

  private async externalIdOf(trackId: string): Promise<string | null> {
    const [source] = this.providers.get(LOCAL_AUDIO) ? await this.tracks.findSources([trackId]) : [];
    return source?.provider === LOCAL_AUDIO ? source.externalId : null;
  }
}
