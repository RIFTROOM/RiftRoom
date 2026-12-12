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

/** The bytes of a local-audio track for the audio endpoint. Availability is checked on every request. */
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
    const [source] = this.providers.get(LOCAL_AUDIO) ? await this.tracks.findSources([trackId]) : [];
    const file = source?.provider === LOCAL_AUDIO ? await this.library.findFile(source.externalId) : null;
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
}
