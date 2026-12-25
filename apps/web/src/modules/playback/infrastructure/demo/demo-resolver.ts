import type { PlaybackResolver } from '../../application/ports/playback-resolver.port';
import { PlaybackError } from '../../domain/playback-error';

/** The provider id of the demo tracks (silent-driver.ts). */
export const DEMO_PROVIDER = 'demo';

/** `resolvePlayback` of the demo: known tracks are "played" by the silent driver for as long as they last. */
export function createDemoResolver(durations: ReadonlyMap<string, number>): PlaybackResolver {
  return {
    async resolve(trackId) {
      const durationMs = durations.get(trackId);
      if (durationMs === undefined) throw new PlaybackError('unavailable');
      return {
        trackId,
        provider: DEMO_PROVIDER,
        media: { kind: 'stream', url: `demo:${durationMs}`, mimeType: 'audio/x-demo' },
        capabilities: { play: true, pause: true, seek: true, positionReadable: true, durationKnown: true, rateAdjustable: false, sync: 'precise', requiresUserAccount: false, backgroundPlayback: false },
      };
    },
  };
}
