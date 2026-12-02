import { describe, expect, it } from 'vitest';
import { createDemoFeed } from '../infrastructure/demo';
import { describeFeedContract } from './feed.contract';

describeFeedContract('demo adapter', () => createDemoFeed());

describe('demo feed data', () => {
  it('has every kind of post the Feed shows: text, track, image and a recommendation', async () => {
    const posts = await createDemoFeed(() => Date.parse('2026-11-26T12:00:00Z')).listPosts();
    expect(posts.some((post) => !post.attachment)).toBe(true);
    expect(posts.map((post) => post.attachment?.kind).filter(Boolean).toSorted()).toEqual(['image', 'recommendation', 'track']);
    expect(posts.every((post) => Date.parse(post.publishedAt) < Date.parse('2026-11-26T12:00:00Z'))).toBe(true);
  });
});
