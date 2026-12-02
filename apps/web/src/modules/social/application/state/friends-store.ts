import { createStore, type StoreApi } from 'zustand/vanilla';
import type { FriendActivity } from '../../domain/friends';
import type { LoadStatus } from './feed-store';

/** Friends Activity snapshot, outside React. */
export interface FriendsState {
  readonly friends: readonly FriendActivity[];
  readonly status: LoadStatus;
}

export type FriendsStore = StoreApi<FriendsState>;

export function createFriendsStore(): FriendsStore {
  return createStore<FriendsState>(() => ({ friends: [], status: 'idle' }));
}
