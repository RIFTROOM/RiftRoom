import type { PlaybackDescriptor } from '@riftroom/contracts';
import type { DriverEvent, PlaybackDriver } from '../application/ports/playback-driver.port';
import type { PlaybackResolver } from '../application/ports/playback-resolver.port';
import { PlaybackError, type PlaybackErrorCode } from '../domain/playback-error';

/** A driver without sound that does only what a test tells it, and writes down what it was asked. */
export function createFakeDriver({ durationMs = 60_000 }: { durationMs?: number } = {}) {
  const calls: string[] = [];
  const listeners = new Set<(event: DriverEvent) => void>();
  let settle: { resolve(): void; reject(error: Error): void } | null = null;
  let position = 0;
  const driver: PlaybackDriver = {
    prime: () => void calls.push('prime'),
    load(media, { positionMs }) {
      calls.push(`load ${media.kind === 'stream' ? media.url : media.embedRef} ${positionMs}`);
      position = positionMs;
      return new Promise((resolve, reject) => {
        settle = { resolve, reject };
      });
    },
    play: () => void calls.push('play'),
    pause: () => void calls.push('pause'),
    seek(positionMs) {
      calls.push(`seek ${positionMs}`);
      position = positionMs;
    },
    positionMs: () => position,
    durationMs: () => durationMs,
    setVolume: (volume) => void calls.push(`volume ${volume}`),
    unload: () => void calls.push('unload'),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dispose: () => void calls.push('dispose'),
  };
  return {
    driver,
    calls,
    /** Calls since the last look, without the noise of priming and volume. */
    take: () => calls.splice(0).filter((call) => call !== 'prime' && !call.startsWith('volume')),
    async loaded() {
      settle?.resolve();
      await flush();
    },
    async loadFails(error: PlaybackErrorCode) {
      settle?.reject(new PlaybackError(error));
      await flush();
    },
    emit(event: DriverEvent | Exclude<DriverEvent['type'], 'failed'>) {
      for (const listener of listeners) listener(typeof event === 'string' ? ({ type: event } as DriverEvent) : event);
    },
    at(positionMs: number) {
      position = positionMs;
      for (const listener of listeners) listener({ type: 'position' });
    },
    listeners,
  };
}

export const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const capabilities = { play: true, pause: true, seek: true, positionReadable: true, durationKnown: true, rateAdjustable: true, sync: 'precise', requiresUserAccount: false, backgroundPlayback: true } as const;

/** Answers at once with a `fake` stream, or with the error set for the track. */
export function createFakeResolver() {
  const errors = new Map<string, PlaybackErrorCode>();
  const asked: string[] = [];
  const resolver: PlaybackResolver = {
    resolve(trackId, { signal }) {
      asked.push(trackId);
      const error = errors.get(trackId);
      if (signal.aborted || error) return Promise.reject(new PlaybackError(error ?? 'network'));
      const descriptor: PlaybackDescriptor = { trackId, provider: 'fake', media: { kind: 'stream', url: `/audio/${trackId}`, mimeType: 'audio/wav' }, capabilities };
      return Promise.resolve(descriptor);
    },
  };
  return { resolver, errors, asked };
}
