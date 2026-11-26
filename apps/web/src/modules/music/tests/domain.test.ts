import { describe, expect, it } from 'vitest';
import { createQueue, currentItem, EMPTY_QUEUE, queueItemId, upNext } from '../domain/queue';
import { createTrack, trackId, trackProgress, type Track } from '../domain/track';

const track = (id: string, durationMs: number | null = 200_000): Track => {
  const result = createTrack({ id, title: `Track ${id}`, artists: ['Artist'], durationMs });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

describe('TrackId / QueueItemId', () => {
  it.each(['t1', 'track_42', 'A-b', 'x'.repeat(64)])('accepts %s', (raw) => {
    expect(trackId(raw).ok).toBe(true);
    expect(queueItemId(raw).ok).toBe(true);
  });

  it.each(['', 'bad id', 't1/x', 'трек', '../t1', 'x'.repeat(65)])('rejects %j', (raw) => {
    expect(trackId(raw)).toEqual({ ok: false, error: 'invalid-track-id' });
    expect(queueItemId(raw)).toEqual({ ok: false, error: 'invalid-queue-item-id' });
  });
});

describe('createTrack', () => {
  it('validates and normalises raw data', () => {
    expect(createTrack({ id: 't1', title: ' Midnight Echo ', artists: [' Ambient Session ', ' '], durationMs: 381_000 })).toEqual({
      ok: true,
      value: { id: 't1', title: 'Midnight Echo', artists: ['Ambient Session'], durationMs: 381_000 },
    });
    expect(createTrack({ id: 't1', title: 'T', artists: ['A'], durationMs: null }).ok).toBe(true);
  });

  it.each([
    [{ id: 'bad id' }, 'invalid-track-id'],
    [{ title: '  ' }, 'empty-title'],
    [{ artists: [] }, 'no-artists'],
    [{ artists: ['  '] }, 'no-artists'],
    [{ durationMs: 0 }, 'invalid-duration'],
    [{ durationMs: -1 }, 'invalid-duration'],
    [{ durationMs: 1.5 }, 'invalid-duration'],
    [{ durationMs: Number.NaN }, 'invalid-duration'],
  ])('refuses %j', (patch, error) => {
    expect(createTrack({ id: 't1', title: 'T', artists: ['A'], durationMs: 1000, ...patch })).toEqual({ ok: false, error });
  });
});

describe('trackProgress', () => {
  it('is the rounded share of the track, clamped to 0–100', () => {
    expect(trackProgress(track('t1', 381_000), 168_000)).toBe(44);
    expect(trackProgress(track('t1', 200_000), 0)).toBe(0);
    expect(trackProgress(track('t1', 200_000), 500_000)).toBe(100);
  });

  it('unknown duration or a nonsense position → 0, never a guess', () => {
    expect(trackProgress(track('t1', null), 10_000)).toBe(0);
    expect(trackProgress(track('t1'), -5)).toBe(0);
    expect(trackProgress(track('t1'), Number.NaN)).toBe(0);
  });
});

describe('MusicQueue', () => {
  const items = [
    { id: 'q1', track: track('t1') },
    { id: 'q2', track: track('t2') },
    { id: 'q3', track: track('t1') }, // the same track twice — two entries
  ];

  it('keeps the order; the current entry and what comes next', () => {
    const result = createQueue({ items, currentIndex: 1 });
    if (!result.ok) throw new Error(result.error);
    expect(currentItem(result.value)?.id).toBe('q2');
    expect(upNext(result.value).map((item) => item.id)).toEqual(['q3']);
  });

  it('an empty queue has no current entry and nothing next', () => {
    expect(createQueue({ items: [], currentIndex: null })).toEqual({ ok: true, value: EMPTY_QUEUE });
    expect(currentItem(EMPTY_QUEUE)).toBeUndefined();
    expect(upNext(EMPTY_QUEUE)).toEqual([]);
  });

  it.each([
    [{ items, currentIndex: null }, 'invalid-current-index'],
    [{ items, currentIndex: 3 }, 'invalid-current-index'],
    [{ items, currentIndex: -1 }, 'invalid-current-index'],
    [{ items, currentIndex: 0.5 }, 'invalid-current-index'],
    [{ items: [], currentIndex: 0 }, 'invalid-current-index'],
    [{ items: [items[0]!, { id: 'q1', track: track('t2') }], currentIndex: 0 }, 'duplicate-queue-item'],
    [{ items: [{ id: 'bad id', track: track('t1') }], currentIndex: 0 }, 'invalid-queue-item-id'],
  ])('refuses %#', (input, error) => {
    expect(createQueue(input)).toEqual({ ok: false, error });
  });
});
