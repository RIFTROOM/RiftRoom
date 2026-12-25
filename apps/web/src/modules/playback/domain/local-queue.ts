/*
 * The listener's own queue (MUS-3). The same track can be in it more than once, so every entry has its own id. Invariant:
 * an empty queue has no current entry; a non-empty one points at one of its entries. Every operation returns a new queue,
 * or the same object when nothing changed.
 *
 * A shuffled queue remembers the order it had (`unshuffled`): turning shuffle off puts every entry back in its place.
 */
export interface QueueEntry {
  readonly id: string;
  readonly trackId: string;
}

export interface LocalQueue {
  readonly items: readonly QueueEntry[];
  readonly currentIndex: number | null;
  /** Only while shuffled: the ids of all entries in the order without the shuffle. */
  readonly unshuffled?: readonly string[];
}

export const EMPTY_LOCAL_QUEUE: LocalQueue = Object.freeze({ items: Object.freeze([]), currentIndex: null });

/** More than a listener queues by hand; keeps a stuck key from growing the list for ever. */
export const MAX_QUEUE_LENGTH = 500;

export const currentEntry = (queue: LocalQueue): QueueEntry | undefined => (queue.currentIndex === null ? undefined : queue.items[queue.currentIndex]);

/** At the end; the first entry of an empty queue becomes the current one. */
export function append(queue: LocalQueue, entry: QueueEntry): LocalQueue {
  if (queue.items.length >= MAX_QUEUE_LENGTH) return queue;
  return { items: [...queue.items, entry], currentIndex: queue.currentIndex ?? 0, ...(queue.unshuffled && { unshuffled: [...queue.unshuffled, entry.id] }) };
}

/** Right after the current entry, and current itself: "play this now" keeps the rest of the queue. */
export function insertAsCurrent(queue: LocalQueue, entry: QueueEntry): LocalQueue {
  const next = insertNext(queue, entry);
  return next.items.length === 1 ? next : { ...next, currentIndex: next.currentIndex! + 1 };
}

/** Right after the current entry; the first entry of an empty queue becomes the current one. */
export function insertNext(queue: LocalQueue, entry: QueueEntry): LocalQueue {
  const current = currentEntry(queue);
  if (!current || queue.currentIndex === null) return { items: [entry], currentIndex: 0 };
  const items = queue.items.toSpliced(queue.currentIndex + 1, 0, entry);
  const order = queue.unshuffled;
  const next = { items, currentIndex: queue.currentIndex, ...(order && { unshuffled: order.toSpliced(order.indexOf(current.id) + 1, 0, entry.id) }) };
  if (items.length <= MAX_QUEUE_LENGTH) return next;
  // A full queue forgets its oldest entry; when that is what plays now, its last one.
  return queue.currentIndex === 0 ? remove(next, items.at(-1)!.id) : remove(next, items[0]!.id);
}

/** A new list instead of the queue. */
export function listQueue(entries: readonly QueueEntry[], index: number): LocalQueue {
  if (entries.length === 0) return EMPTY_LOCAL_QUEUE;
  const wanted = Math.max(0, Math.min(index, entries.length - 1));
  // Of a longer list — the part that starts with the wanted entry.
  const from = entries.length > MAX_QUEUE_LENGTH ? Math.min(wanted, entries.length - MAX_QUEUE_LENGTH) : 0;
  return { items: entries.slice(from, from + MAX_QUEUE_LENGTH), currentIndex: wanted - from };
}

/**
 * Upcoming entries in a random order; what plays now and before stays. `random` — a number from 0 up to, not including, 1.
 * With `all` (a list that has just been put in place) nothing was played yet: every other entry becomes upcoming.
 */
export function shuffle(queue: LocalQueue, random: () => number, { all = false }: { readonly all?: boolean } = {}): LocalQueue {
  const current = currentEntry(queue);
  if (!current || queue.currentIndex === null || queue.unshuffled) return queue;
  const played = all ? [current] : queue.items.slice(0, queue.currentIndex + 1);
  const upcoming = all ? queue.items.toSpliced(queue.currentIndex, 1) : queue.items.slice(queue.currentIndex + 1);
  for (let index = upcoming.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [upcoming[index], upcoming[other]] = [upcoming[other]!, upcoming[index]!];
  }
  return { items: [...played, ...upcoming], currentIndex: played.length - 1, unshuffled: queue.items.map(({ id }) => id) };
}

/** Every entry back in its place; the current one stays current. */
export function unshuffle(queue: LocalQueue): LocalQueue {
  const { items, unshuffled: order } = queue;
  if (!order) return queue;
  const current = currentEntry(queue);
  const byId = new Map(items.map((item) => [item.id, item]));
  const restored = order.flatMap((id) => byId.get(id) ?? []);
  return { items: restored, currentIndex: current ? restored.indexOf(current) : null };
}

export function jumpTo(queue: LocalQueue, id: string): LocalQueue {
  const index = queue.items.findIndex((item) => item.id === id);
  return index === -1 || index === queue.currentIndex ? queue : { ...queue, currentIndex: index };
}

/** The neighbour of the current entry, if there is one. */
export function neighbour(queue: LocalQueue, step: 1 | -1): QueueEntry | undefined {
  return queue.currentIndex === null ? undefined : queue.items[queue.currentIndex + step];
}

/** Removing the current entry makes the one after it current (or the last one left). */
export function remove(queue: LocalQueue, id: string): LocalQueue {
  const index = queue.items.findIndex((item) => item.id === id);
  if (index === -1 || queue.currentIndex === null) return queue;
  const items = queue.items.toSpliced(index, 1);
  if (items.length === 0) return EMPTY_LOCAL_QUEUE;
  const currentIndex = index < queue.currentIndex ? queue.currentIndex - 1 : Math.min(queue.currentIndex, items.length - 1);
  return { items, currentIndex, ...orderOf(queue, items) };
}

/** Moves an upcoming entry one place among the upcoming ones; what plays now and before stays where it is. */
export function moveUpcoming(queue: LocalQueue, id: string, step: 1 | -1): LocalQueue {
  const from = queue.items.findIndex((item) => item.id === id);
  const to = from + step;
  if (from === -1 || queue.currentIndex === null || from <= queue.currentIndex || to <= queue.currentIndex || to >= queue.items.length) return queue;
  const entry = queue.items[from]!;
  return { ...queue, items: queue.items.toSpliced(from, 1).toSpliced(to, 0, entry) };
}

/** Drops everything after the current entry. */
export function clearUpcoming(queue: LocalQueue): LocalQueue {
  if (queue.currentIndex === null || queue.currentIndex === queue.items.length - 1) return queue;
  const items = queue.items.slice(0, queue.currentIndex + 1);
  return { items, currentIndex: queue.currentIndex, ...orderOf(queue, items) };
}

/** The remembered order of the entries that are left. */
function orderOf({ unshuffled }: LocalQueue, left: readonly QueueEntry[]): Pick<LocalQueue, 'unshuffled'> {
  if (!unshuffled) return {};
  const ids = new Set(left.map(({ id }) => id));
  return { unshuffled: unshuffled.filter((id) => ids.has(id)) };
}
