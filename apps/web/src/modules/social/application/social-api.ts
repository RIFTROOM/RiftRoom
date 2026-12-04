import type { FeedStore } from './state/feed-store';
import type { FriendsStore } from './state/friends-store';
import type { FeedUseCases } from './use-cases/feed-use-cases';
import type { FriendsUseCases } from './use-cases/friends-use-cases';

/** What the rest of the app (presentation, providers) may use from the Social module. */
export interface SocialModuleApi {
  readonly feed: {
    readonly store: FeedStore;
    readonly useCases: Omit<FeedUseCases, 'dispose'>;
  };
  readonly friends: {
    readonly store: FriendsStore;
    readonly useCases: Omit<FriendsUseCases, 'dispose'>;
  };
}
