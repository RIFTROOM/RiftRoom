import { describe, expect, it } from 'vitest';
import { createPost, newestFirst, postId, type Post } from '../domain/post';

const post = (id: string, origin: Post['origin'], hoursAgo: number): Post => {
  const result = createPost({
    id,
    author: { name: 'A', handle: '@a' },
    publishedAt: new Date(Date.parse('2026-11-26T12:00:00Z') - hoursAgo * 3_600_000).toISOString(),
    text: `post ${id}`,
    origin,
    likeCount: 0,
    commentCount: 0,
  });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

describe('PostId', () => {
  it.each(['p1', 'post_42', 'A-b'])('accepts %s', (raw) => expect(postId(raw).ok).toBe(true));
  it.each(['', 'bad id', 'p/1', 'x'.repeat(65)])('rejects %j', (raw) => expect(postId(raw)).toEqual({ ok: false, error: 'invalid-post-id' }));
});

describe('createPost', () => {
  const base = { id: 'p1', author: { name: 'A', handle: '@a' }, publishedAt: '2026-11-26T10:00:00Z', text: ' hi ', origin: 'friend' as const, likeCount: 1, commentCount: 0 };

  it('validates and trims', () => {
    expect(createPost(base)).toMatchObject({ ok: true, value: { id: 'p1', text: 'hi' } });
    expect(createPost({ ...base, text: '', attachment: { kind: 'image', alt: 'x', seed: 1 } }).ok).toBe(true);
  });

  it.each([
    [{ id: 'bad id' }, 'invalid-post-id'],
    [{ text: '   ' }, 'empty-post'],
    [{ publishedAt: 'yesterday' }, 'invalid-date'],
    [{ likeCount: -1 }, 'invalid-count'],
    [{ commentCount: 1.5 }, 'invalid-count'],
  ])('refuses %j', (patch, error) => {
    expect(createPost({ ...base, ...patch })).toEqual({ ok: false, error });
  });
});

describe('newestFirst', () => {
  it('orders the Feed newest first without changing the input', () => {
    const posts = [post('a', 'friend', 5), post('b', 'recommended', 1), post('c', 'friend', 2)];
    expect(newestFirst(posts).map((p) => p.id)).toEqual(['b', 'c', 'a']);
    expect(posts.map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});
