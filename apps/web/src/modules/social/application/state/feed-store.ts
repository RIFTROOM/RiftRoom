import { createStore, type StoreApi } from 'zustand/vanilla';
import { EMPTY_COMPOSITION, type Composition, type CompositionError } from '../../domain/composer';
import type { Post, PostId } from '../../domain/post';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Feed state outside React (zustand/vanilla — L4; ADR-0006): it survives the Feed unmounting while a
 * module occupies the main area.
 *
 * Two sources, never mixed: `posts` come from the FeedPort (the server, demo today); `localPosts` are
 * published on this device only and live here until reload — nothing is sent anywhere. When a
 * publishing port arrives (Social backend), a local post becomes a request to it, not a fake success.
 */
export interface FeedState {
  readonly posts: readonly Post[];
  readonly status: LoadStatus;
  readonly localPosts: readonly Post[];
  /** The viewer's likes and the posts they hid — local demo state. */
  readonly liked: Readonly<Partial<Record<PostId, true>>>;
  readonly hidden: Readonly<Partial<Record<PostId, true>>>;
  /** The composer survives leaving Home and coming back (like the Chat drafts). */
  readonly composer: Composition & { readonly error: CompositionError | null };
}

export type FeedStore = StoreApi<FeedState>;

export function createFeedStore(): FeedStore {
  return createStore<FeedState>(() => ({
    posts: [],
    status: 'idle',
    localPosts: [],
    liked: {},
    hidden: {},
    composer: { ...EMPTY_COMPOSITION, error: null },
  }));
}
