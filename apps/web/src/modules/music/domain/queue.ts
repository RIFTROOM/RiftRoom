import { fail, ok, type Result } from './result';
import type { Track } from './track';

/*
 * The listening queue: what plays now and what comes next. One track can be queued more than once,
 * so every entry has its own QueueItemId (rooms and playlists will add, move and remove entries).
 */
export type QueueItemId = string & { readonly __brand: 'QueueItemId' };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function queueItemId(raw: string): Result<QueueItemId, 'invalid-queue-item-id'> {
  return ID.test(raw) ? ok(raw as QueueItemId) : fail('invalid-queue-item-id');
}

export interface QueueItem {
  readonly id: QueueItemId;
  readonly track: Track;
}

export interface MusicQueue {
  readonly items: readonly QueueItem[];
  /** Index of the current entry; `null` only for an empty queue. */
  readonly currentIndex: number | null;
}

export type QueueError = 'invalid-queue-item-id' | 'duplicate-queue-item' | 'invalid-current-index';

/**
 * Invariants: entry ids are valid and unique; an empty queue has no current entry; a non-empty
 * queue points at one of its entries.
 */
export function createQueue(input: {
  items: readonly { id: string; track: Track }[];
  currentIndex: number | null;
}): Result<MusicQueue, QueueError> {
  const items: QueueItem[] = [];
  const seen = new Set<string>();
  for (const raw of input.items) {
    const id = queueItemId(raw.id);
    if (!id.ok) return id;
    if (seen.has(id.value)) return fail('duplicate-queue-item');
    seen.add(id.value);
    items.push({ id: id.value, track: raw.track });
  }
  const { currentIndex } = input;
  const valid =
    items.length === 0 ? currentIndex === null : currentIndex !== null && Number.isInteger(currentIndex) && currentIndex >= 0 && currentIndex < items.length;
  if (!valid) return fail('invalid-current-index');
  return ok({ items, currentIndex });
}

export const EMPTY_QUEUE: MusicQueue = { items: [], currentIndex: null };

/** The entry playing now, if any. */
export function currentItem(queue: MusicQueue): QueueItem | undefined {
  return queue.currentIndex === null ? undefined : queue.items[queue.currentIndex];
}

/** Entries after the current one, in order. */
export function upNext(queue: MusicQueue): readonly QueueItem[] {
  return queue.currentIndex === null ? [] : queue.items.slice(queue.currentIndex + 1);
}
