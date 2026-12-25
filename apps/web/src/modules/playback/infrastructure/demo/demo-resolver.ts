import type { PlaybackResolver } from '../../application/ports/playback-resolver.port';
import { PlaybackError } from '../../domain/playback-error';

/** `resolvePlayback` of the demo: a file the page may ask for, played by the same driver as the API's own. */
export function createDemoResolver(media: (trackId: string) => Promise<{ readonly url: string; readonly mimeType: string } | null>): PlaybackResolver {
  return {
    async resolve(trackId) {
      const found = await media(trackId).catch(() => {
        throw new PlaybackError('network');
      });
      if (!found) throw new PlaybackError('unavailable');
      return {
        trackId,
        provider: 'local-audio',
        media: { kind: 'stream', ...found },
        capabilities: { play: true, pause: true, seek: true, positionReadable: true, durationKnown: true, rateAdjustable: true, sync: 'precise', requiresUserAccount: false, backgroundPlayback: true },
      };
    },
  };
}
