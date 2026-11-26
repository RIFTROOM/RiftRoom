import { describe, expect, it, vi } from 'vitest';
import type { PlaybackSessionPort } from '../application/ports/playback-session.port';

/**
 * Contract of PlaybackSessionPort — the demo session today, the adapter over the PlaybackEngine
 * later. It checks what React (useSyncExternalStore) and the Music use cases rely on.
 */
export function describePlaybackSessionContract(name: string, create: () => PlaybackSessionPort) {
  describe(`PlaybackSessionPort contract — ${name}`, () => {
    it('has a stable, non-empty identity', () => {
      const session = create();
      expect(session.id).not.toBe('');
      expect(session.id).toBe(session.id);
    });

    it('getState is a stable snapshot: the same object until something changes', () => {
      const session = create();
      expect(session.getState()).toBe(session.getState());
      const before = session.getState();
      session.togglePlayback();
      expect(session.getState()).not.toBe(before);
    });

    it('togglePlayback flips playing / paused and back, without moving the position', () => {
      const session = create();
      const before = session.getState();
      session.togglePlayback();
      expect(session.getState().status).toBe(before.status === 'playing' ? 'paused' : 'playing');
      expect(session.getState().positionMs).toBe(before.positionMs);
      session.togglePlayback();
      expect(session.getState()).toEqual(before);
    });

    it('notifies every subscriber of a change; an unsubscribed listener hears nothing more', () => {
      const session = create();
      const first = vi.fn();
      const second = vi.fn();
      const unsubscribeFirst = session.subscribe(first);
      const unsubscribeSecond = session.subscribe(second);
      session.togglePlayback();
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(1);
      unsubscribeFirst();
      unsubscribeFirst(); // idempotent
      session.togglePlayback();
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(2);
      unsubscribeSecond();
    });
  });
}
