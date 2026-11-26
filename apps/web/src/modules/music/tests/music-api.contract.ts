import { describe, expect, it } from 'vitest';
import type { MusicApiPort } from '../application/ports/music-api.port';
import { createQueue, currentItem } from '../domain/queue';
import { createTrack, trackId } from '../domain/track';

/**
 * Contract of MusicApiPort — every adapter (demo today, HTTP later) runs this same suite (rule F9d).
 * It checks what the Music module relies on, not where the data comes from.
 */
export function describeMusicApiContract(name: string, create: () => MusicApiPort) {
  describe(`MusicApiPort contract — ${name}`, () => {
    it('returns a queue that satisfies the domain invariants', async () => {
      const queue = await create().getQueue();
      // Re-validating through the domain proves ids, uniqueness and the current index.
      const again = createQueue({ items: queue.items.map((item) => ({ id: item.id, track: item.track })), currentIndex: queue.currentIndex });
      expect(again.ok).toBe(true);
      for (const { track } of queue.items) {
        expect(trackId(track.id).ok).toBe(true);
        expect(createTrack({ ...track, artists: [...track.artists] }).ok).toBe(true);
      }
    });

    it('a non-empty queue has a current entry', async () => {
      const queue = await create().getQueue();
      if (queue.items.length > 0) expect(currentItem(queue)).toBeDefined();
      else expect(queue.currentIndex).toBeNull();
    });

    it('answers the same queue on repeated calls', async () => {
      const api = create();
      expect(await api.getQueue()).toEqual(await api.getQueue());
    });

    it('returns copies: mutating a result does not change what the adapter returns next', async () => {
      const api = create();
      const first = (await api.getQueue()) as unknown as { items: { track: { title: string } }[] };
      const original = first.items[0]?.track.title;
      if (first.items[0]) first.items[0].track.title = 'changed';
      expect((await api.getQueue()).items[0]?.track.title).toBe(original);
    });
  });
}
