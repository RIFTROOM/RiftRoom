import { describe, expect, it } from 'vitest';
import { composePost, EMPTY_COMPOSITION, POST_MAX_LENGTH, validateComposition } from '../domain/composer';
import { byActivity, createFriendActivity, type FriendActivity, type FriendStatus, type Presence } from '../domain/friends';
import { createPost, postId } from '../domain/post';

describe('validateComposition', () => {
  it('trims the text; an empty composition without an attachment is "empty-post"', () => {
    expect(validateComposition({ text: '  привіт  ', attachment: null })).toEqual({ ok: true, value: { text: 'привіт', attachment: null } });
    expect(validateComposition(EMPTY_COMPOSITION)).toEqual({ ok: false, error: 'empty-post' });
    expect(validateComposition({ text: ' \n\t ', attachment: null })).toEqual({ ok: false, error: 'empty-post' });
  });

  it('an attachment alone is a post', () => {
    expect(validateComposition({ text: '', attachment: { kind: 'image', alt: 'x', seed: 1 } }).ok).toBe(true);
  });

  it(`more than ${POST_MAX_LENGTH} characters (after trimming) is "too-long"`, () => {
    expect(validateComposition({ text: 'a'.repeat(POST_MAX_LENGTH), attachment: null }).ok).toBe(true);
    expect(validateComposition({ text: ` ${'a'.repeat(POST_MAX_LENGTH)} `, attachment: null }).ok).toBe(true);
    expect(validateComposition({ text: 'a'.repeat(POST_MAX_LENGTH + 1), attachment: null })).toEqual({ ok: false, error: 'too-long' });
  });
});

describe('composePost', () => {
  it("is the viewer's own post: origin self, no likes or comments, the given time", () => {
    const id = postId('local-1');
    if (!id.ok) throw new Error('id');
    const post = composePost(id.value, { name: 'Гість', handle: '@guest' }, new Date('2026-11-26T12:00:00Z'), {
      text: 'Слухаю',
      attachment: { kind: 'track', title: 'T', artist: 'A', durationMs: null },
    });
    expect(post).toEqual({
      id: 'local-1',
      author: { name: 'Гість', handle: '@guest' },
      publishedAt: '2026-11-26T12:00:00.000Z',
      text: 'Слухаю',
      attachment: { kind: 'track', title: 'T', artist: 'A', durationMs: null },
      origin: 'self',
      likeCount: 0,
      commentCount: 0,
    });
  });
});

describe('listening-session posts', () => {
  const base = { id: 'p6', author: { name: 'Нічні сесії', handle: '@n' }, publishedAt: '2026-11-26T10:00:00Z', text: '', origin: 'friend' as const, likeCount: 0, commentCount: 0 };
  const session = { kind: 'listening-session' as const, roomName: 'Нічна кімната', hostName: 'Ірина', participants: 6, track: { title: 'Northern Lights', artist: 'Glasshouse' } };

  it('accepts a room with a name and at least one participant (the track is optional)', () => {
    expect(createPost({ ...base, attachment: session }).ok).toBe(true);
    const { track: _track, ...noTrack } = session;
    expect(createPost({ ...base, attachment: noTrack }).ok).toBe(true);
  });

  it.each([
    ['an empty room name', { ...session, roomName: '  ' }],
    ['no participants', { ...session, participants: 0 }],
    ['a fractional count', { ...session, participants: 2.5 }],
  ])('rejects %s', (_case, attachment) => {
    expect(createPost({ ...base, attachment })).toEqual({ ok: false, error: 'invalid-attachment' });
  });
});

const make = (id: string, name: string, presence: Presence, status: FriendStatus): FriendActivity => {
  const result = createFriendActivity({ id, name, presence, status });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

describe('FriendActivity', () => {
  it('validates id, name and status', () => {
    expect(createFriendActivity({ id: 'f1', name: ' Марія ', presence: 'online', status: { kind: 'idle' } })).toMatchObject({ ok: true, value: { name: 'Марія' } });
    expect(createFriendActivity({ id: 'bad id', name: 'М', presence: 'online', status: { kind: 'idle' } })).toEqual({ ok: false, error: 'invalid-friend-id' });
    expect(createFriendActivity({ id: 'f1', name: ' ', presence: 'online', status: { kind: 'idle' } })).toEqual({ ok: false, error: 'empty-name' });
  });

  it('an offline friend does nothing "now"; a room needs a name and participants', () => {
    expect(createFriendActivity({ id: 'f1', name: 'М', presence: 'offline', status: { kind: 'listening', title: 'T', artist: 'A' } })).toEqual({ ok: false, error: 'invalid-status' });
    expect(createFriendActivity({ id: 'f1', name: 'М', presence: 'online', status: { kind: 'in-room', roomName: '', participants: 3 } })).toEqual({ ok: false, error: 'invalid-status' });
    expect(createFriendActivity({ id: 'f1', name: 'М', presence: 'online', status: { kind: 'in-room', roomName: 'R', participants: 0 } })).toEqual({ ok: false, error: 'invalid-status' });
  });

  it('byActivity: online before away before offline; in a room, then listening, then idle; then by name — input untouched', () => {
    const input = [
      make('f4', 'Олексій', 'offline', { kind: 'idle' }),
      make('f3', 'Данило', 'away', { kind: 'listening', title: 'T', artist: 'A' }),
      make('f5', 'Богдан', 'online', { kind: 'idle' }),
      make('f1', 'Марія', 'online', { kind: 'listening', title: 'T', artist: 'A' }),
      make('f2', 'Ірина', 'online', { kind: 'in-room', roomName: 'R', participants: 6 }),
      make('f6', 'Анна', 'online', { kind: 'listening', title: 'T', artist: 'A' }),
    ];
    expect(byActivity(input).map((friend) => friend.id)).toEqual(['f2', 'f6', 'f1', 'f5', 'f3', 'f4']);
    expect(input[0]?.id).toBe('f4');
  });
});
