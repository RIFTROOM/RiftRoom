import type { MusicApiPort } from '../../application/ports/music-api.port';
import { createQueue, type MusicQueue } from '../../domain/queue';
import { createTrack, type Track } from '../../domain/track';
import { DEMO_QUEUE, DEMO_TRACKS } from './demo-tracks';

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: string }, what: string): T {
  if (!result.ok) throw new Error(`Demo music data: invalid ${what} (${result.error}).`);
  return result.value;
}

function trackFor(tracks: ReadonlyMap<string, Track>, id: string): Track {
  const track = tracks.get(id);
  if (!track) throw new Error(`Demo music data: the queue refers to an unknown track ${id}.`);
  return track;
}

/**
 * Demo MusicApiPort: an in-memory catalogue validated through the domain (MVP.md). No network, no
 * audio. Wired only by app/composition/adapters.demo.ts in the demo build (rule F9). Returns fresh
 * copies, like a network adapter would.
 */
export function createDemoMusicApi(): MusicApiPort {
  const tracks = new Map<string, Track>(DEMO_TRACKS.map((raw) => [raw.id, unwrap(createTrack(raw), `track ${raw.id}`)]));
  const queue: MusicQueue = unwrap(
    createQueue({
      items: DEMO_QUEUE.items.map((item) => ({ id: item.id, track: trackFor(tracks, item.trackId) })),
      currentIndex: DEMO_QUEUE.currentIndex,
    }),
    'queue',
  );
  return {
    getQueue: async () => structuredClone(queue),
  };
}
