import type { FriendActivity } from '../../domain/friends';

/** What friends are doing — a snapshot (demo today; the Social backend with presence later). */
export interface FriendsActivityPort {
  listActivity(): Promise<readonly FriendActivity[]>;
}
