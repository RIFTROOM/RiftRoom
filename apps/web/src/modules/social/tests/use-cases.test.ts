import { describe, expect, it, vi } from 'vitest';
import type { FeedPort } from '../application/ports/feed.port';
import { createFeedStore } from '../application/state/feed-store';
import { createFeedUseCases } from '../application/use-cases/feed-use-cases';
import { createPost, type Post } from '../domain/post';
import { createSocialModule } from '../social.module';

const post = (id: string): Post => {
  const result = createPost({ id, author: { name: 'A', handle: '@a' }, publishedAt: '2026-11-26T10:00:00Z', text: id, origin: 'friend', likeCount: 0, commentCount: 0 });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

function setup({ fail = false } = {}) {
  let failing = fail;
  const listPosts = vi.fn(async () => {
    if (failing) throw new Error('offline');
    return [post('p1'), post('p2')];
  });
  const api: FeedPort = { listPosts };
  const store = createFeedStore();
  const useCases = createFeedUseCases({ api, store });
  return { store, useCases, listPosts, recover: () => (failing = false) };
}

describe('loadFeed', () => {
  it('loads once (loading → ready); concurrent calls share the request', async () => {
    const { store, useCases, listPosts } = setup();
    const pending = Promise.all([useCases.loadFeed(), useCases.loadFeed()]);
    expect(store.getState().status).toBe('loading');
    await pending;
    await useCases.loadFeed();
    expect(store.getState().status).toBe('ready');
    expect(listPosts).toHaveBeenCalledTimes(1);
  });

  it('an adapter failure is an error state; the next call fetches again', async () => {
    const { store, useCases, listPosts, recover } = setup({ fail: true });
    await useCases.loadFeed();
    expect(store.getState().status).toBe('error');
    recover();
    await useCases.loadFeed();
    expect(store.getState()).toMatchObject({ status: 'ready' });
    expect(listPosts).toHaveBeenCalledTimes(2);
  });
});

describe('likes (local state)', () => {
  it('toggles likes of loaded posts; unknown or invalid ids are ignored', async () => {
    const { store, useCases } = setup();
    await useCases.loadFeed();
    useCases.toggleLike('p1');
    useCases.toggleLike('p9');
    useCases.toggleLike('bad id');
    expect(store.getState().liked).toEqual({ p1: true });
    useCases.toggleLike('p1');
    expect(store.getState().liked).toEqual({});
  });
});

describe('dispose', () => {
  it('drops late posts and ignores commands', async () => {
    const { store, useCases } = setup();
    const pending = useCases.loadFeed();
    useCases.dispose();
    await pending;
    expect(store.getState()).toMatchObject({ status: 'loading', posts: [] });
    useCases.toggleLike('p1');
    expect(store.getState().liked).toEqual({});
  });

  it('the module factory starts loading at once', async () => {
    const social = createSocialModule({ feed: { listPosts: async () => [post('p1')] } });
    await vi.waitFor(() => expect(social.feed.store.getState().status).toBe('ready'));
    social.dispose();
  });
});
