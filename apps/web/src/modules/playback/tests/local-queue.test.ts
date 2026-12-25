import { describe, expect, it } from 'vitest';
import {
  append,
  clearUpcoming,
  currentEntry,
  EMPTY_LOCAL_QUEUE,
  insertAsCurrent,
  insertNext,
  jumpTo,
  listQueue,
  MAX_QUEUE_LENGTH,
  moveUpcoming,
  neighbour,
  remove,
  shuffle,
  unshuffle,
  type LocalQueue,
} from '../domain/local-queue';

const entry = (id: string) => ({ id, trackId: `track-${id}` });
const queue = (ids: string, current: number | null): LocalQueue => ({ items: [...ids].map(entry), currentIndex: current });
const ids = (of: LocalQueue) => of.items.map(({ id }) => id).join('');

describe('local queue', () => {
  it('the first entry becomes current; later ones wait', () => {
    const one = append(EMPTY_LOCAL_QUEUE, entry('a'));
    expect(currentEntry(one)?.id).toBe('a');
    expect(append(one, entry('b'))).toEqual(queue('ab', 0));
  });

  it('"play now" goes right after the current entry and keeps the rest', () => {
    expect(insertAsCurrent(queue('abc', 0), entry('x'))).toEqual(queue('axbc', 1));
    expect(insertAsCurrent(EMPTY_LOCAL_QUEUE, entry('x'))).toEqual(queue('x', 0));
  });

  it('is limited: nothing is added past the end, "play now" drops the oldest entry', () => {
    const full: LocalQueue = { items: Array.from({ length: MAX_QUEUE_LENGTH }, (_, i) => entry(String(i))), currentIndex: 10 };
    expect(append(full, entry('x'))).toBe(full);
    const next = insertAsCurrent(full, entry('x'));
    expect(next.items).toHaveLength(MAX_QUEUE_LENGTH);
    expect(currentEntry(next)?.id).toBe('x');
  });

  it('"play next" waits right after the current entry', () => {
    expect(insertNext(queue('abc', 1), entry('x'))).toEqual(queue('abxc', 1));
    expect(insertNext(EMPTY_LOCAL_QUEUE, entry('x'))).toEqual(queue('x', 0));
    const full = listQueue(Array.from({ length: MAX_QUEUE_LENGTH }, (_, i) => entry(String(i))), 0);
    const next = insertNext(full, entry('x'));
    expect(next.items).toHaveLength(MAX_QUEUE_LENGTH);
    expect([currentEntry(next)?.id, neighbour(next, 1)?.id]).toEqual(['0', 'x']);
  });

  it('a list takes the place of the queue; of a very long one, the part with the wanted track', () => {
    expect(listQueue([...'abc'].map(entry), 1)).toEqual(queue('abc', 1));
    expect(listQueue([], 3)).toBe(EMPTY_LOCAL_QUEUE);
    const long = Array.from({ length: MAX_QUEUE_LENGTH + 50 }, (_, i) => entry(String(i)));
    for (const index of [0, 30, MAX_QUEUE_LENGTH + 49]) {
      const list = listQueue(long, index);
      expect(list.items).toHaveLength(MAX_QUEUE_LENGTH);
      expect(currentEntry(list)?.id).toBe(String(index));
    }
  });

  it('shuffle changes only what comes next; turning it off puts everything back, also what was added meanwhile', () => {
    const shuffled = shuffle(queue('abcdef', 1), () => 0);
    expect(ids(shuffled).slice(0, 2)).toBe('ab');
    expect(ids(shuffled)).not.toBe('abcdef');
    expect([...ids(shuffled)].toSorted().join('')).toBe('abcdef');
    expect(shuffle(shuffled, () => 0)).toBe(shuffled);

    const changed = remove(append(insertAsCurrent(shuffled, entry('x')), entry('y')), 'e');
    const restored = unshuffle(changed);
    expect(restored).toEqual(queue('abxcdfy', 2));
    expect(unshuffle(restored)).toBe(restored);
    expect(unshuffle(clearUpcoming(shuffled))).toEqual(queue('ab', 1));
  });

  it('a list that is started shuffled begins with the chosen track and misses none', () => {
    const shuffled = shuffle(queue('abcdef', 3), () => 0.5, { all: true });
    expect(shuffled.currentIndex).toBe(0);
    expect(currentEntry(shuffled)?.id).toBe('d');
    expect([...ids(shuffled)].toSorted().join('')).toBe('abcdef');
    expect(unshuffle(shuffled)).toEqual(queue('abcdef', 3));
  });

  it('knows its neighbours', () => {
    expect(neighbour(queue('abc', 1), 1)?.id).toBe('c');
    expect(neighbour(queue('abc', 1), -1)?.id).toBe('a');
    expect(neighbour(queue('abc', 2), 1)).toBeUndefined();
    expect(neighbour(queue('abc', 0), -1)).toBeUndefined();
    expect(neighbour(EMPTY_LOCAL_QUEUE, 1)).toBeUndefined();
  });

  it('removing keeps the current entry; removing the current one moves on', () => {
    expect(remove(queue('abc', 1), 'a')).toEqual(queue('bc', 0));
    expect(remove(queue('abc', 1), 'c')).toEqual(queue('ab', 1));
    expect(remove(queue('abc', 1), 'b')).toEqual({ ...queue('ac', 1) });
    expect(currentEntry(remove(queue('abc', 2), 'c'))?.id).toBe('b');
    expect(remove(queue('a', 0), 'a')).toBe(EMPTY_LOCAL_QUEUE);
  });

  it('moves only upcoming entries, one place at a time', () => {
    const q = queue('abcd', 0);
    expect(ids(moveUpcoming(q, 'c', -1))).toBe('acbd');
    expect(ids(moveUpcoming(q, 'c', 1))).toBe('abdc');
    expect(moveUpcoming(q, 'b', -1)).toBe(q); // would go before what plays now
    expect(moveUpcoming(q, 'd', 1)).toBe(q);
    expect(moveUpcoming(q, 'a', 1)).toBe(q);
  });

  it('clears what is next and nothing else; an unknown id changes nothing', () => {
    const q = queue('abcd', 1);
    expect(clearUpcoming(q)).toEqual(queue('ab', 1));
    expect(clearUpcoming(queue('ab', 1))).toEqual(queue('ab', 1));
    for (const same of [remove(q, 'x'), jumpTo(q, 'x'), jumpTo(q, 'b'), moveUpcoming(q, 'x', 1)]) expect(same).toBe(q);
    expect(clearUpcoming(EMPTY_LOCAL_QUEUE)).toBe(EMPTY_LOCAL_QUEUE);
  });
});
