import { createQueue, currentItem, EMPTY_QUEUE, type MusicQueue } from '../../domain/queue';
import type { TrackId } from '../../domain/track';
import type { TrackText } from '../state/music-store';
import type { MusicContext, MusicUseCaseDeps } from './context';

/** Sound comes back to this after "mute" of a player that was silent already. */
const AUDIBLE_VOLUME = 0.65;

export interface PlayerEvents {
  /** The track has started (not: goes on after a pause). */
  readonly onPlayed: (id: TrackId) => void;
}

/**
 * The player as Music shows it. Nothing here starts sound except `playList`, `togglePlay`, `playEntry`, `next`,
 * `previous` and `playFromLine`, and each is a user's press.
 */
export function createPlayerUseCases({ library, controls, store }: MusicUseCaseDeps, context: MusicContext, { onPlayed }: PlayerEvents) {
  let shown = controls.getState();
  let soundingEntry: string | null = null;
  let volumeBeforeMute = AUDIBLE_VOLUME;
  let textRequest = new AbortController();

  /** The queue of the player with the tracks behind its ids; one that is not known yet appears when it is. */
  function showQueue(): void {
    const { items, currentIndex } = controls.getState().queue;
    const known = items.flatMap(({ id, trackId }) => {
      const track = context.known.get(trackId);
      return track ? [{ id, track }] : [];
    });
    const currentId = currentIndex === null ? undefined : items[currentIndex]?.id;
    const index = known.findIndex(({ id }) => id === currentId);
    const queue = createQueue({ items: known, currentIndex: index });
    const next: MusicQueue = index !== -1 && queue.ok ? queue.value : EMPTY_QUEUE;
    if (next !== store.getState().queue) store.setState({ queue: next });
  }
  context.onLearned((tracks) => {
    const { items } = store.getState().queue;
    const wanted = controls.getState().queue.items;
    const learned = new Set<string>(tracks.map(({ track }) => track.id));
    if (items.length < wanted.length && wanted.some(({ trackId }) => learned.has(trackId))) showQueue();
  });

  const offControls = controls.subscribe(() => {
    const before = shown;
    shown = controls.getState();
    const { queue, phase, error } = shown;
    if (error === 'signed-out' && before.error !== error) context.signedOut();
    if (queue !== before.queue) showQueue();
    if (phase === before.phase && queue === before.queue) return;
    const entry = queue.currentIndex === null ? undefined : queue.items[queue.currentIndex];
    if (!entry || phase === 'ended') {
      soundingEntry = null;
      // The next track, or this one again, may already be on its way: only the real end clears the picture.
      queueMicrotask(() => {
        const { phase: now, queue: left } = controls.getState();
        if ((now === 'ended' || left.items.length === 0) && store.getState().backdropUrl !== null) store.setState({ backdropUrl: null });
      });
    } else if (phase === 'playing' && entry.id !== soundingEntry) {
      soundingEntry = entry.id;
      const track = context.known.get(entry.trackId);
      store.setState({ backdropUrl: track?.coverUrl ?? null });
      if (track) onPlayed(track.id);
    }
  });

  const isCurrent = (id: TrackId) => currentItem(store.getState().queue)?.track.id === id;
  const setText = (text: TrackText) => store.setState({ text });

  return {
    /** After the account has changed: silence and an empty queue. */
    reset(): void {
      textRequest.abort();
      controls.stop();
    },
    dispose(): void {
      textRequest.abort();
      offControls();
    },

    useCases: {
      /** Plays a list from one of its tracks; the track that is already current is paused or goes on. */
      playList(ids: readonly TrackId[], id: TrackId): void {
        const index = ids.indexOf(id);
        if (!context.active() || index === -1 || !context.knows(id)) return;
        if (isCurrent(id) && controls.getState().wantsPlay) controls.pause();
        else controls.setQueue(ids, { index, autoplay: true });
      },
      /** The whole list from the start; shuffled — from any of its tracks. */
      playAll(ids: readonly TrackId[]): void {
        if (!context.active() || ids.length === 0) return;
        const index = controls.getState().shuffled ? Math.floor(Math.random() * ids.length) : 0;
        controls.setQueue(ids, { index, autoplay: true });
      },
      enqueue(id: TrackId): void {
        if (!context.active() || !context.knows(id)) return;
        controls.enqueue(id);
        context.note('queued');
      },
      enqueueNext(id: TrackId): void {
        if (!context.active() || !context.knows(id)) return;
        controls.enqueueNext(id);
        context.note('queued-next');
      },
      togglePlay: () => controls.toggle(),
      playEntry(entryId: string): void {
        if (currentItem(store.getState().queue)?.id === entryId) controls.toggle();
        else controls.jumpTo(entryId);
      },
      removeEntry: (entryId: string) => controls.removeFromQueue(entryId),
      moveEntry: (entryId: string, step: 1 | -1) => controls.moveInQueue(entryId, step),
      clearUpcoming: () => controls.clearUpcoming(),
      next: () => controls.next(),
      previous: () => controls.previous(),
      seek: (positionMs: number) => controls.seek(positionMs),
      /** From this line of the text, also when the player was paused. */
      playFromLine(startMs: number): void {
        controls.seek(startMs);
        controls.play();
      },
      setVolume: (volume: number) => controls.setVolume(volume),
      toggleMute(): void {
        const { volume } = controls.getState();
        if (volume > 0) volumeBeforeMute = volume;
        controls.setVolume(volume > 0 ? 0 : volumeBeforeMute);
      },
      toggleShuffle(): void {
        const shuffled = !controls.getState().shuffled;
        controls.setShuffled(shuffled);
        context.note(shuffled ? 'shuffle-on' : 'shuffle-off');
      },
      toggleRepeat(): void {
        const repeatOne = !controls.getState().repeatOne;
        controls.setRepeatOne(repeatOne);
        context.note(repeatOne ? 'repeat-on' : 'repeat-off');
      },
      /** Reads the text of the current track; the one that is already here is not asked for again. */
      async loadText(): Promise<void> {
        const track = currentItem(store.getState().queue)?.track;
        const { text } = store.getState();
        if (!context.active() || !track || (text?.trackId === track.id && text.status !== 'error')) return;
        textRequest.abort();
        if (!track.hasLyrics) return setText({ trackId: track.id, status: 'none', lyrics: null });
        const mine = new AbortController();
        textRequest = mine;
        setText({ trackId: track.id, status: 'loading', lyrics: null });
        try {
          const lyrics = await library.lyrics(track.id, { signal: mine.signal });
          if (!mine.signal.aborted) setText({ trackId: track.id, status: lyrics ? 'ready' : 'none', lyrics });
        } catch (error) {
          if (mine.signal.aborted) return;
          setText({ trackId: track.id, status: 'error', lyrics: null });
          context.failed(error);
        }
      },
    },
  };
}
