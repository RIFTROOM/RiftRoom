import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Post, PostId } from '../../domain/post';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Feed state outside React (zustand/vanilla — L4; ADR-0006): it survives the Feed unmounting while a
 * module occupies the main area. The viewer's likes are local demo state — nothing is sent.
 */
export interface FeedState {
  readonly posts: readonly Post[];
  readonly status: LoadStatus;
  readonly liked: Readonly<Partial<Record<PostId, true>>>;
}

export type FeedStore = StoreApi<FeedState>;

export function createFeedStore(): FeedStore {
  return createStore<FeedState>(() => ({ posts: [], status: 'idle', liked: {} }));
}
