import { describe, expect, it } from 'vitest';
import { MUSIC_PAGE_LIMIT, MUSIC_ROUTES, PlaybackDescriptorSchema, SetLikeRequestSchema, TrackListQuerySchema, TrackLyricsSchema, TrackSchema } from '../src/index.js';

const ID = '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11';
const track = { id: ID, title: 'Дрон', artists: ['Synth'], album: null, durationMs: 90_000, attribution: null, genre: null, coverUrl: null, hasLyrics: false, liked: false };
const capabilities = {
  play: true, pause: true, seek: true, positionReadable: true, durationKnown: true, rateAdjustable: true, sync: 'precise', requiresUserAccount: false, backgroundPlayback: true,
};

describe('music contracts', () => {
  it('a track has an id, a title and at least one artist — and nothing about its provider or file', () => {
    expect(TrackSchema.safeParse(track).success).toBe(true);
    expect(TrackSchema.safeParse({ ...track, durationMs: null }).success).toBe(true);
    for (const change of [{ artists: [] }, { title: '' }, { id: 'local-1' }, { durationMs: 0 }, { storageKey: 'audio/ab' }]) {
      expect(TrackSchema.safeParse({ ...track, ...change }).success).toBe(false);
    }
  });

  it('a cover is a versioned path of this API, never an address elsewhere', () => {
    expect(TrackSchema.safeParse({ ...track, coverUrl: `${MUSIC_ROUTES.cover(ID)}?v=0123456789abcdef` }).success).toBe(true);
    for (const coverUrl of [MUSIC_ROUTES.cover(ID), `https://example.com${MUSIC_ROUTES.cover(ID)}?v=0123456789abcdef`, '']) {
      expect(TrackSchema.safeParse({ ...track, coverUrl }).success).toBe(false);
    }
  });

  it('a text has at least one line; a line has a time or null', () => {
    const lyrics = { trackId: ID, synced: true, lines: [{ startMs: 0, text: 'Перший' }, { startMs: 1500, text: '' }] };
    expect(TrackLyricsSchema.safeParse(lyrics).success).toBe(true);
    expect(TrackLyricsSchema.safeParse({ ...lyrics, synced: false, lines: [{ startMs: null, text: 'Перший' }] }).success).toBe(true);
    for (const lines of [[], [{ startMs: -1, text: 'x' }], [{ text: 'x' }]]) expect(TrackLyricsSchema.safeParse({ ...lyrics, lines }).success).toBe(false);
  });

  it('a list query is read from URL strings, with defaults and limits', () => {
    expect(TrackListQuerySchema.parse({})).toEqual({ query: '', limit: 30 });
    expect(TrackListQuerySchema.parse({ query: 'дрон', limit: '5', cursor: 'WyJhIl0' })).toEqual({ query: 'дрон', limit: 5, cursor: 'WyJhIl0' });
    for (const bad of [{ limit: '0' }, { limit: String(MUSIC_PAGE_LIMIT + 1) }, { cursor: '' }, { cursor: 'a=b' }, { offset: '1' }, { query: 'x'.repeat(201) }, { userId: ID }, { query: ['a', 'b'] }]) {
      expect(TrackListQuerySchema.safeParse(bad).success).toBe(false);
    }
  });

  it('a descriptor is a stream or an embed of one provider', () => {
    const stream = { trackId: ID, provider: 'local-audio', media: { kind: 'stream', url: MUSIC_ROUTES.audio(ID), mimeType: 'audio/wav' }, capabilities };
    expect(PlaybackDescriptorSchema.safeParse(stream).success).toBe(true);
    expect(PlaybackDescriptorSchema.safeParse({ ...stream, media: { kind: 'embed', embedRef: 'x' } }).success).toBe(true);
    expect(PlaybackDescriptorSchema.safeParse({ ...stream, media: { ...stream.media, mimeType: 'text/html' } }).success).toBe(false);
    expect(PlaybackDescriptorSchema.safeParse({ ...stream, media: { ...stream.media, secret: 'x' } }).success).toBe(false);
  });

  it('a like is an explicit state, never a toggle', () => {
    expect(SetLikeRequestSchema.safeParse({ liked: true }).success).toBe(true);
    expect(SetLikeRequestSchema.safeParse({}).success).toBe(false);
    expect(SetLikeRequestSchema.safeParse({ liked: true, userId: ID }).success).toBe(false);
  });
});
