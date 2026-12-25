import { describe, expect, it } from 'vitest';
import { createDemoFeed } from '../infrastructure/demo';
import { describeFeedContract } from './feed.contract';

const songs = async () => ['Перша', 'Друга', 'Третя'].map((title) => ({ title, artist: 'Suno', durationMs: 1_000, coverUrl: `/${title}.jpg` }));

describeFeedContract('demo adapter', () => createDemoFeed());

describe('demo feed data', () => {
  it('has every kind of post the Feed shows: text, track, image, recommendation and a listening session', async () => {
    const posts = await createDemoFeed({ now: () => Date.parse('2026-11-26T12:00:00Z'), songs }).listPosts();
    expect(posts.some((post) => !post.attachment)).toBe(true);
    expect(posts.map((post) => post.attachment?.kind).filter(Boolean).toSorted()).toEqual(['image', 'listening-session', 'recommendation', 'track']);
    expect(posts.every((post) => Date.parse(post.publishedAt) < Date.parse('2026-11-26T12:00:00Z'))).toBe(true);
    expect(posts.find((post) => post.attachment?.kind === 'track')?.attachment).toMatchObject({ title: 'Перша', coverUrl: '/Перша.jpg' });
  });

  it('names no music that is not in the library', async () => {
    const posts = await createDemoFeed().listPosts();
    expect(posts.map((post) => post.attachment?.kind).filter(Boolean).toSorted()).toEqual(['image', 'listening-session']);
    expect(posts.some((post) => post.attachment?.kind === 'listening-session' && post.attachment.track)).toBe(false);
  });
});
