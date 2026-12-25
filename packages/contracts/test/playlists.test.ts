import { describe, expect, it } from 'vitest';
import {
  CreatePlaylistRequestSchema,
  MovePlaylistTrackRequestSchema,
  PLAYLIST_TITLE_MAX_LENGTH,
  PlaylistListQuerySchema,
  PlaylistSummarySchema,
  SetPlaylistTrackRequestSchema,
} from '../src/index.js';

const ID = '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11';

describe('playlist contracts', () => {
  it('a title is trimmed, not empty and limited', () => {
    expect(CreatePlaylistRequestSchema.parse({ title: '  Вечір ' })).toEqual({ title: 'Вечір' });
    for (const title of ['', '   ', 'x'.repeat(PLAYLIST_TITLE_MAX_LENGTH + 1)]) expect(CreatePlaylistRequestSchema.safeParse({ title }).success).toBe(false);
  });

  it('nobody names the owner: neither a request nor a response has one', () => {
    const summary = { id: ID, title: 'Вечір', trackCount: 0, coverUrl: null, contains: null };
    expect(PlaylistSummarySchema.safeParse(summary).success).toBe(true);
    expect(PlaylistSummarySchema.safeParse({ ...summary, ownerId: ID }).success).toBe(false);
    expect(CreatePlaylistRequestSchema.safeParse({ title: 'Вечір', ownerId: ID }).success).toBe(false);
    expect(PlaylistListQuerySchema.safeParse({ ownerId: ID }).success).toBe(false);
  });

  it('membership is an explicit state, and a place is before a track or at the end', () => {
    expect(SetPlaylistTrackRequestSchema.safeParse({ included: false }).success).toBe(true);
    expect(SetPlaylistTrackRequestSchema.safeParse({}).success).toBe(false);
    expect(MovePlaylistTrackRequestSchema.safeParse({ before: ID }).success).toBe(true);
    expect(MovePlaylistTrackRequestSchema.safeParse({ before: null }).success).toBe(true);
    expect(MovePlaylistTrackRequestSchema.safeParse({}).success).toBe(false);
  });
});
