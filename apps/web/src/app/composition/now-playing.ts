import type { MusicModuleApi } from '../../modules/music';
import type { NowPlayingPort } from '../../modules/social';

/**
 * The Social composer's "current track", read from the Music module's store. Lives in the composition
 * root so Social never depends on Music (rule F2): the two modules meet only through this port.
 * Read-only — attaching a track to a post never changes playback.
 */
export function createNowPlayingFromMusic(music: Pick<MusicModuleApi, 'store'>): NowPlayingPort {
  return {
    current() {
      const { queue } = music.store.getState();
      const track = queue.currentIndex === null ? undefined : queue.items[queue.currentIndex]?.track;
      return track ? { kind: 'track', title: track.title, artist: track.artists.join(', '), ...(track.coverUrl !== undefined && { coverUrl: track.coverUrl }), durationMs: track.durationMs } : null;
    },
    subscribe(listener) {
      return music.store.subscribe((state, previous) => {
        if (state.queue !== previous.queue) listener();
      });
    },
  };
}
