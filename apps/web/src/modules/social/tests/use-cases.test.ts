import { describe, expect, it, vi } from 'vitest';
import type { FeedPort } from '../application/ports/feed.port';
import type { FriendsActivityPort } from '../application/ports/friends-activity.port';
import type { NowPlayingPort } from '../application/ports/now-playing.port';
import { fixedViewer } from '../application/ports/viewer.port';
import { createFeedStore } from '../application/state/feed-store';
import { createFriendsStore } from '../application/state/friends-store';
import { createFeedUseCases, DEMO_IMAGE } from '../application/use-cases/feed-use-cases';
import { createFriendsUseCases } from '../application/use-cases/friends-use-cases';
import { POST_MAX_LENGTH, type ComposerAttachment } from '../domain/composer';
import { createFriendActivity, type FriendActivity } from '../domain/friends';
import { createPost, type Post } from '../domain/post';
import { createSocialModule } from '../social.module';

const post = (id: string): Post => {
  const result = createPost({ id, author: { name: 'A', handle: '@a' }, publishedAt: '2026-11-26T10:00:00Z', text: id, origin: 'friend', likeCount: 0, commentCount: 0 });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const VIEWER = { name: 'Гість', handle: '@guest' };
const viewer = fixedViewer(VIEWER);
const NOW = new Date('2026-11-26T12:00:00Z');
type Track = Extract<ComposerAttachment, { kind: 'track' }>;
const TRACK: Track = { kind: 'track', title: 'Midnight Echo', artist: 'Ambient Session', durationMs: 381_000 };

/** A controllable "now playing" (the composition root builds the real one over Music). */
function nowPlayingStub(initial: Track | null = null) {
  let current = initial;
  const listeners = new Set<() => void>();
  const port: NowPlayingPort = {
    current: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    port,
    listeners,
    play(track: Track | null) {
      current = track;
      for (const listener of listeners) listener();
    },
  };
}

function setup({ fail = false, playing = null as Track | null } = {}) {
  let failing = fail;
  const listPosts = vi.fn(async () => {
    if (failing) throw new Error('offline');
    return [post('p1'), post('p2')];
  });
  const api: FeedPort = { listPosts };
  const store = createFeedStore();
  const nowPlaying = nowPlayingStub(playing);
  const useCases = createFeedUseCases({ api, store, viewer, nowPlaying: nowPlaying.port, now: () => NOW });
  return { store, useCases, listPosts, nowPlaying, recover: () => (failing = false) };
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

  it('local posts are kept apart from the server posts and survive a (re)load', async () => {
    const { store, useCases } = setup({ fail: true });
    await useCases.loadFeed();
    useCases.setComposerText('Мій пост');
    expect(useCases.publishLocally().ok).toBe(true);
    // The FeedPort answer replaces `posts` only; `localPosts` is never sent to or overwritten by it.
    await useCases.loadFeed();
    expect(store.getState().localPosts.map((p) => p.id)).toEqual(['local-1']);
    expect(store.getState().status).toBe('error');
  });
});

describe('likes (local state)', () => {
  it('toggles likes of loaded and local posts; unknown or invalid ids are ignored', async () => {
    const { store, useCases } = setup();
    await useCases.loadFeed();
    useCases.toggleLike('p1');
    useCases.toggleLike('p9');
    useCases.toggleLike('bad id');
    expect(store.getState().liked).toEqual({ p1: true });
    useCases.toggleLike('p1');
    expect(store.getState().liked).toEqual({});
    useCases.setComposerText('x');
    useCases.publishLocally();
    useCases.toggleLike('local-1');
    expect(store.getState().liked).toEqual({ 'local-1': true });
  });
});

describe('hide, undo, delete', () => {
  it('hides a known post and brings it back; unknown ids are ignored', async () => {
    const { store, useCases } = setup();
    await useCases.loadFeed();
    useCases.hidePost('p2');
    useCases.hidePost('p9');
    expect(store.getState().hidden).toEqual({ p2: true });
    useCases.undoHide('p2');
    expect(store.getState().hidden).toEqual({});
  });

  it('deletes only local posts (and their like); server posts stay', async () => {
    const { store, useCases } = setup();
    await useCases.loadFeed();
    useCases.setComposerText('x');
    useCases.publishLocally();
    useCases.toggleLike('local-1');
    useCases.deleteLocalPost('p1');
    expect(store.getState().posts.map((p) => p.id)).toEqual(['p1', 'p2']);
    useCases.deleteLocalPost('local-1');
    expect(store.getState().localPosts).toEqual([]);
    expect(store.getState().liked).toEqual({});
  });
});

describe('composer', () => {
  it('publishes locally: validated, newest on top, by the viewer, composer reset', () => {
    const { store, useCases } = setup();
    useCases.setComposerText('  Перший  ');
    const first = useCases.publishLocally();
    useCases.setComposerText('Другий');
    useCases.publishLocally();
    expect(first).toMatchObject({ ok: true, post: { id: 'local-1', text: 'Перший', origin: 'self', author: VIEWER, publishedAt: NOW.toISOString() } });
    expect(store.getState().localPosts.map((p) => p.text)).toEqual(['Другий', 'Перший']);
    expect(store.getState().composer).toEqual({ text: '', attachment: null, error: null });
  });

  it('an empty or too long composition is refused with an error kept in the store; typing clears it', () => {
    const { store, useCases } = setup();
    expect(useCases.publishLocally()).toEqual({ ok: false, error: 'empty-post' });
    expect(store.getState().composer.error).toBe('empty-post');
    useCases.setComposerText('a'.repeat(POST_MAX_LENGTH + 1));
    expect(store.getState().composer.error).toBeNull();
    expect(useCases.publishLocally()).toEqual({ ok: false, error: 'too-long' });
    expect(store.getState()).toMatchObject({ localPosts: [], composer: { error: 'too-long', text: 'a'.repeat(POST_MAX_LENGTH + 1) } });
  });

  it('attaches the current track only when something is loaded; follows Music through the port', () => {
    const { store, useCases, nowPlaying } = setup();
    const changed = vi.fn();
    const unsubscribe = useCases.subscribeNowPlaying(changed);
    expect(useCases.canAttachNowPlaying()).toBe(false);
    expect(useCases.attachNowPlaying()).toBe(false);
    nowPlaying.play(TRACK);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(useCases.canAttachNowPlaying()).toBe(true);
    expect(useCases.attachNowPlaying()).toBe(true);
    expect(store.getState().composer.attachment).toEqual(TRACK);
    unsubscribe();
    expect(nowPlaying.listeners.size).toBe(0);
  });

  it('an attachment alone can be published; the demo image is replaceable and removable', () => {
    const { store, useCases } = setup({ playing: TRACK });
    useCases.attachDemoImage();
    expect(store.getState().composer.attachment).toEqual(DEMO_IMAGE);
    useCases.attachNowPlaying();
    expect(store.getState().composer.attachment).toEqual(TRACK);
    useCases.removeAttachment();
    expect(store.getState().composer.attachment).toBeNull();
    useCases.attachDemoImage();
    expect(useCases.publishLocally()).toMatchObject({ ok: true, post: { text: '', attachment: DEMO_IMAGE } });
  });

  it('reset clears text, attachment and error', () => {
    const { store, useCases } = setup();
    useCases.publishLocally();
    useCases.setComposerText('x');
    useCases.attachDemoImage();
    useCases.resetComposer();
    expect(store.getState().composer).toEqual({ text: '', attachment: null, error: null });
  });

  it('without a NowPlaying port nothing can be attached (and subscribing is a no-op)', () => {
    const useCases = createFeedUseCases({ api: { listPosts: async () => [] }, store: createFeedStore(), viewer });
    expect(useCases.canAttachNowPlaying()).toBe(false);
    expect(useCases.attachNowPlaying()).toBe(false);
    expect(() => useCases.subscribeNowPlaying(() => {})()).not.toThrow();
  });
});

describe('dispose', () => {
  it('drops late posts and ignores commands', async () => {
    const { store, useCases } = setup({ playing: TRACK });
    const pending = useCases.loadFeed();
    useCases.dispose();
    await pending;
    expect(store.getState()).toMatchObject({ status: 'loading', posts: [] });
    useCases.toggleLike('p1');
    useCases.setComposerText('x');
    useCases.attachDemoImage();
    expect(useCases.attachNowPlaying()).toBe(false);
    expect(useCases.publishLocally().ok).toBe(false);
    expect(store.getState()).toMatchObject({ liked: {}, localPosts: [], composer: { text: '', attachment: null } });
  });
});

const friend = (id: string): FriendActivity => {
  const result = createFriendActivity({ id, name: id, presence: 'online', status: { kind: 'idle' } });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

function friendsSetup({ fail = false } = {}) {
  let failing = fail;
  const listActivity = vi.fn(async () => {
    if (failing) throw new Error('offline');
    return [friend('f1')];
  });
  const api: FriendsActivityPort = { listActivity };
  const store = createFriendsStore();
  return { store, listActivity, useCases: createFriendsUseCases({ api, store }), recover: () => (failing = false) };
}

describe('Friends Activity', () => {
  it('one snapshot: concurrent calls share the request, no reload once ready', async () => {
    const { store, useCases, listActivity } = friendsSetup();
    await Promise.all([useCases.loadFriendsActivity(), useCases.loadFriendsActivity()]);
    await useCases.loadFriendsActivity();
    expect(listActivity).toHaveBeenCalledTimes(1);
    expect(store.getState()).toMatchObject({ status: 'ready', friends: [{ id: 'f1' }] });
  });

  it('an error can be retried', async () => {
    const { store, useCases, listActivity, recover } = friendsSetup({ fail: true });
    await useCases.loadFriendsActivity();
    expect(store.getState().status).toBe('error');
    recover();
    await useCases.loadFriendsActivity();
    expect(store.getState().status).toBe('ready');
    expect(listActivity).toHaveBeenCalledTimes(2);
  });

  it('dispose drops a late snapshot; nothing keeps polling (no timers)', async () => {
    vi.useFakeTimers();
    try {
      const { store, useCases, listActivity } = friendsSetup();
      const pending = useCases.loadFriendsActivity();
      useCases.dispose();
      await pending;
      expect(store.getState().friends).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(listActivity).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('createSocialModule', () => {
  it('starts loading the Feed and Friends Activity at once; dispose stops both', async () => {
    const social = createSocialModule({ feed: { listPosts: async () => [post('p1')] }, friends: { listActivity: async () => [] }, viewer });
    await vi.waitFor(() => {
      expect(social.feed.store.getState().status).toBe('ready');
      expect(social.friends.store.getState().status).toBe('ready');
    });
    social.dispose();
    social.feed.useCases.setComposerText('x');
    expect(social.feed.store.getState().composer.text).toBe('');
  });
});
