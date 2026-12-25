import { Inject, Injectable } from '@nestjs/common';
import { MUSIC_ROUTES } from '@riftroom/contracts';
import { LOCAL_AUDIO, LOCAL_AUDIO_LIBRARY, type LocalAudioLibrary } from '../../application/ports/local-audio-library.port.js';
import type { MusicProvider, ProviderPage, ProviderTrack, ResolvedMedia, SearchPage } from '../../application/ports/music-provider.port.js';
import type { Capabilities, TrackSource } from '../../domain/track.js';

/** `<audio>` on our own files with HTTP Range: everything is controllable and measurable (ADR-0004 §3). */
const CAPABILITIES: Capabilities = Object.freeze({
  play: true,
  pause: true,
  seek: true,
  positionReadable: true,
  durationKnown: true,
  rateAdjustable: true,
  sync: 'precise',
  requiresUserAccount: false,
  backgroundPlayback: true,
});

/** RIFTROOM's own audio library as a MusicProvider. No network, no secret, no third-party service. */
@Injectable()
export class LocalAudioProvider implements MusicProvider {
  readonly id = LOCAL_AUDIO;

  constructor(@Inject(LOCAL_AUDIO_LIBRARY) private readonly library: LocalAudioLibrary) {}

  capabilities(): Capabilities {
    return CAPABILITIES;
  }

  search(page: SearchPage): Promise<ProviderPage> {
    return this.library.search(page);
  }

  getTracks(externalIds: readonly string[]): Promise<readonly ProviderTrack[]> {
    return this.library.findTracks(externalIds);
  }

  async resolvePlayback({ trackId, externalId }: TrackSource): Promise<ResolvedMedia | null> {
    const file = await this.library.findFile(externalId);
    // A same-origin path, not a signed URL: every request of it checks the session and the availability.
    return file === null ? null : { kind: 'stream', url: MUSIC_ROUTES.audio(trackId), mimeType: file.mimeType };
  }

  getLyrics({ externalId }: TrackSource): Promise<string | null> {
    return this.library.findLyrics(externalId);
  }
}
