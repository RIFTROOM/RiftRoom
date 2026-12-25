import type { DriverEvent, PlaybackDriver } from '../../modules/playback/application/ports/playback-driver.port';
import { PlaybackError } from '../../modules/playback/domain/playback-error';

/** Process-wide counters: tests read deltas to prove that no move or route re-creates the player. */
export const silentDriverLifecycle = { created: 0, disposed: 0 };

const TICK_MS = 250;

/**
 * The demo's driver: a clock without sound — no audio element, no Web Audio, no request. The demo catalogue has no
 * recordings; everything above the driver (the engine, the queue, the interface) is the real one.
 * `media.url` is `demo:<length in ms>` (demo-resolver.ts). `ticking: false` — time stands still (tests).
 */
export function createSilentDriver({ ticking = true }: { readonly ticking?: boolean } = {}): PlaybackDriver {
  silentDriverLifecycle.created += 1;
  const listeners = new Set<(event: DriverEvent) => void>();
  let durationMs: number | null = null;
  let position = 0;
  let startedAt: number | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let disposed = false;

  const emit = (event: DriverEvent) => {
    for (const listener of listeners) listener(event);
  };
  const now = () => (startedAt === null || !ticking ? position : Math.min(durationMs ?? 0, position + performance.now() - startedAt));
  function halt(): void {
    position = Math.round(now());
    startedAt = null;
    clearInterval(timer);
  }
  function tick(): void {
    if (durationMs === null || now() < durationMs) return emit({ type: 'position' });
    halt();
    emit({ type: 'ended' });
  }

  return {
    prime: () => undefined,
    load(media, { positionMs }) {
      halt();
      const length = media.kind === 'stream' && media.url.startsWith('demo:') ? Number(media.url.slice('demo:'.length)) : Number.NaN;
      if (!Number.isFinite(length)) return Promise.reject(new PlaybackError('unsupported'));
      durationMs = length;
      position = Math.min(positionMs, length);
      return Promise.resolve();
    },
    play() {
      if (disposed || startedAt !== null) return;
      if (durationMs !== null && position >= durationMs) position = 0;
      startedAt = performance.now();
      if (ticking) timer = setInterval(tick, TICK_MS);
      emit({ type: 'started' });
    },
    pause() {
      if (startedAt === null) return;
      halt();
      emit({ type: 'stopped' });
    },
    seek(positionMs) {
      position = positionMs;
      if (startedAt !== null) startedAt = performance.now();
      emit({ type: 'position' });
    },
    positionMs: () => (durationMs === null ? null : Math.round(now())),
    durationMs: () => durationMs,
    setVolume: () => undefined,
    unload() {
      halt();
      durationMs = null;
      position = 0;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      halt();
      listeners.clear();
      silentDriverLifecycle.disposed += 1;
    },
  };
}
