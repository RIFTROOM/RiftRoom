import {
  append,
  clearUpcoming,
  currentEntry,
  EMPTY_LOCAL_QUEUE,
  insertAsCurrent,
  insertNext,
  jumpTo,
  listQueue,
  moveUpcoming,
  neighbour,
  remove,
  shuffle,
  unshuffle,
  type LocalQueue,
} from '../domain/local-queue';
import type { PlaybackEngine } from './playback-engine';
import type { PlaybackControlPort, PlaybackControlState } from './ports/playback-control.port';

/** "Previous" within the first seconds means the previous track; later — the start of this one. */
export const PREVIOUS_RESTARTS_AFTER_MS = 3_000;

export interface LocalController extends PlaybackControlPort {
  dispose(): void;
}

/** LocalController — listening alone: the listener's own queue drives the engine (ADR-0004 §5, MUS-2, MUS-3). */
export function createLocalController(engine: PlaybackEngine, createEntryId: () => string, random: () => number = Math.random): LocalController {
  let queue = EMPTY_LOCAL_QUEUE;
  let shuffled = false;
  let repeatOne = false;
  let state = snapshot();
  const listeners = new Set<() => void>();

  function snapshot(): PlaybackControlState {
    const { phase, wantsPlay, error, positionMs, durationMs, volume } = engine.getState();
    return { phase, wantsPlay, error, positionMs, durationMs, volume, queue, shuffled, repeatOne };
  }
  function changed(): void {
    state = snapshot();
    for (const listener of listeners) listener();
  }

  /** Puts the queue in place; a different current entry is loaded. */
  function apply(next: LocalQueue, autoplay: boolean, positionMs?: number): void {
    if (next === queue) return;
    const before = currentEntry(queue)?.id;
    queue = next;
    const entry = currentEntry(next);
    if (entry?.id === before) changed();
    // The engine's own change is what the listeners hear of.
    else if (entry) engine.load(entry.trackId, { autoplay, ...(positionMs === undefined ? {} : { positionMs }) });
    else engine.unload();
  }

  const step = (direction: 1 | -1) => {
    const entry = neighbour(queue, direction);
    if (entry) apply(jumpTo(queue, entry.id), true);
  };

  const offEngine = engine.subscribe(changed);
  // The track ended by itself: the next one goes on. After an error nothing is skipped — the user decides.
  const offEnded = engine.onEnded(() => {
    if (!repeatOne) return step(1);
    engine.seek(0);
    engine.play();
  });

  return {
    engineId: engine.id,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    play: () => engine.play(),
    pause: () => engine.pause(),
    toggle: () => (engine.getState().wantsPlay ? engine.pause() : engine.play()),
    next: () => step(1),
    previous() {
      if (engine.getState().positionMs > PREVIOUS_RESTARTS_AFTER_MS || !neighbour(queue, -1)) engine.seek(0);
      else step(-1);
    },
    seek: (positionMs) => engine.seek(positionMs),
    setVolume: (volume) => engine.setVolume(volume),

    playNow(trackId) {
      if (currentEntry(queue)?.trackId === trackId) engine.play();
      else apply(insertAsCurrent(queue, { id: createEntryId(), trackId }), true);
    },
    setQueue(trackIds, { index = 0, autoplay, positionMs }) {
      const playing = currentEntry(queue);
      const goesOn = playing !== undefined && playing.trackId === trackIds[index];
      const list = listQueue(
        trackIds.map((trackId, at) => (goesOn && at === index ? playing : { id: createEntryId(), trackId })),
        index,
      );
      apply(shuffled ? shuffle(list, random, { all: true }) : list, autoplay, positionMs);
      if (goesOn && autoplay) engine.play();
    },
    jumpTo(entryId) {
      if (currentEntry(queue)?.id === entryId) engine.play();
      else apply(jumpTo(queue, entryId), true);
    },
    enqueue: (trackId) => apply(append(queue, { id: createEntryId(), trackId }), false),
    enqueueNext: (trackId) => apply(insertNext(queue, { id: createEntryId(), trackId }), false),
    setShuffled(next) {
      if (next === shuffled) return;
      shuffled = next;
      queue = next ? shuffle(queue, random) : unshuffle(queue);
      changed();
    },
    setRepeatOne(next) {
      if (next === repeatOne) return;
      repeatOne = next;
      changed();
    },
    removeFromQueue: (entryId) => apply(remove(queue, entryId), engine.getState().wantsPlay),
    moveInQueue: (entryId, direction) => apply(moveUpcoming(queue, entryId, direction), false),
    clearUpcoming: () => apply(clearUpcoming(queue), false),
    stop: () => apply(EMPTY_LOCAL_QUEUE, false),

    dispose() {
      offEngine();
      offEnded();
      listeners.clear();
    },
  };
}
