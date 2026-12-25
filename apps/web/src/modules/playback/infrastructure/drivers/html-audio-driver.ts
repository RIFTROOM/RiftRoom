import type { DriverEvent, PlaybackDriver } from '../../application/ports/playback-driver.port';
import { PlaybackError, type PlaybackErrorCode } from '../../domain/playback-error';
import { createPlainOutput, type MediaOutput } from './media-output';

/**
 * HtmlAudioDriver — `stream` media through ONE `<audio>` element (ADR-0004 §4), the only place in the app that creates
 * one (rule F8). The element is created with the driver and belongs to the document, not to React: it sits outside `#root`,
 * so no render, route or moved widget can touch, recreate or restart it. Every track reuses it.
 *
 * Seeking is the browser's own: it asks the API for the bytes it lacks (HTTP Range). `output` — the speakers, or the
 * equalizer in front of them (infrastructure/audio).
 */
export function createHtmlAudioDriver(target: Document = document, output: MediaOutput = createPlainOutput()): PlaybackDriver {
  const audio = target.createElement('audio');
  audio.hidden = true;
  audio.preload = 'auto';
  audio.dataset['riftroomPlayer'] = 'local-audio';
  target.body.append(audio);
  output.attach(audio);

  const listeners = new Set<(event: DriverEvent) => void>();
  const lifetime = new AbortController();
  /** The load in progress; null when the media is there, or when there is none. */
  let pending: { resolve(): void; reject(error: PlaybackError): void; positionMs: number } | null = null;
  /** There is media whose events mean something. */
  let active = false;
  /** Counts plays, so the answer of a superseded one is dropped. */
  let attempt = 0;

  const emit = (event: DriverEvent) => {
    if (active && !pending) for (const listener of listeners) listener(event);
  };
  const on = (type: keyof HTMLMediaElementEventMap, handler: () => void) => audio.addEventListener(type, handler, { signal: lifetime.signal });

  on('loadedmetadata', () => {
    if (!pending) return;
    if (pending.positionMs > 0) audio.currentTime = pending.positionMs / 1000;
    const { resolve } = pending;
    pending = null;
    resolve();
  });
  on('error', () => {
    const error = codeOf(audio.error);
    if (!pending) return emit({ type: 'failed', error });
    const { reject } = pending;
    pending = null;
    reject(new PlaybackError(error));
  });
  // The element's events arrive a moment later than the facts, so each one is checked against the element as it is now.
  on('playing', () => !audio.paused && emit({ type: 'started' }));
  on('waiting', () => !audio.paused && emit({ type: 'waiting' }));
  on('pause', () => audio.paused && !audio.ended && emit({ type: 'stopped' }));
  on('ended', () => audio.ended && emit({ type: 'ended' }));
  on('timeupdate', () => emit({ type: 'position' }));
  on('seeked', () => {
    emit({ type: 'position' });
    // A seek inside buffered media may end without a new `playing`.
    if (!audio.paused && !audio.ended && audio.readyState >= audio.HAVE_FUTURE_DATA) emit({ type: 'started' });
  });

  function unload(): void {
    attempt += 1;
    active = false;
    pending = null;
    if (!audio.hasAttribute('src')) return;
    audio.pause();
    audio.removeAttribute('src');
    // Drops the connection and the buffer; without `src` nothing is loaded again.
    audio.load();
  }

  return {
    prime() {
      // WebKit lets an element play later if it was loaded inside a user's gesture. Without `src` this fetches nothing.
      if (!active) audio.load();
      output.wake();
    },

    load(media, { positionMs }) {
      unload();
      if (media.kind !== 'stream') return Promise.reject(new PlaybackError('unsupported'));
      return new Promise((resolve, reject) => {
        active = true;
        pending = { resolve, reject, positionMs };
        // Setting `src` starts the load; one more load() would only ask the API twice.
        audio.src = media.url;
      });
    },

    play() {
      attempt += 1;
      const mine = attempt;
      output.wake();
      audio.play().catch((error: unknown) => {
        if (mine !== attempt) return;
        const name = error instanceof Error || error instanceof DOMException ? error.name : '';
        if (name === 'NotAllowedError') emit({ type: 'blocked' });
        // AbortError: a pause or another track came first. A failure of the media itself arrives as `error`.
        else if (name !== 'AbortError' && audio.error === null) emit({ type: 'failed', error: 'unsupported' });
      });
    },
    pause() {
      attempt += 1;
      audio.pause();
    },
    seek(positionMs) {
      if (active && !pending) audio.currentTime = positionMs / 1000;
    },
    positionMs: () => (active && !pending ? Math.round(audio.currentTime * 1000) : null),
    durationMs: () => (active && Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : null),
    setVolume: (volume) => output.setVolume(volume),
    unload,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dispose() {
      unload();
      lifetime.abort();
      listeners.clear();
      output.detach();
      audio.remove();
    },
  };
}

function codeOf(error: MediaError | null): PlaybackErrorCode {
  switch (error?.code) {
    case 3: // MEDIA_ERR_DECODE
      return 'decode';
    case 4: // MEDIA_ERR_SRC_NOT_SUPPORTED — also any HTTP error before the first byte of audio
      return 'unsupported';
    default:
      return 'network';
  }
}
