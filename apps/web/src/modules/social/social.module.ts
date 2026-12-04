import type { FeedPort } from './application/ports/feed.port';
import type { FriendsActivityPort } from './application/ports/friends-activity.port';
import type { NowPlayingPort } from './application/ports/now-playing.port';
import type { ViewerPort } from './application/ports/viewer.port';
import type { SocialModuleApi } from './application/social-api';
import { createFeedStore } from './application/state/feed-store';
import { createFriendsStore } from './application/state/friends-store';
import { createFeedUseCases } from './application/use-cases/feed-use-cases';
import { createFriendsUseCases } from './application/use-cases/friends-use-cases';

export interface SocialModuleDeps {
  readonly feed: FeedPort;
  readonly friends: FriendsActivityPort;
  /** Who posts: built by the composition root over Auth (Social does not know Auth's internals). */
  readonly viewer: ViewerPort;
  readonly nowPlaying?: NowPlayingPort;
  readonly now?: () => Date;
}

export interface SocialModule extends SocialModuleApi {
  /** Drops late results and ignores later commands; the module holds no subscriptions or timers. Idempotent. */
  dispose(): void;
}

/**
 * Factory of the Social module (Feed, composer, Friends Activity of the D-15 app shell) — called once
 * by the composition root (rule F3b), outside React. It starts loading the Feed and the activity.
 */
export function createSocialModule({ feed, friends, viewer, nowPlaying, now }: SocialModuleDeps): SocialModule {
  const feedStore = createFeedStore();
  const { dispose: disposeFeed, ...feedUseCases } = createFeedUseCases({ api: feed, store: feedStore, viewer, nowPlaying, now });
  const friendsStore = createFriendsStore();
  const { dispose: disposeFriends, ...friendsUseCases } = createFriendsUseCases({ api: friends, store: friendsStore });
  void feedUseCases.loadFeed();
  void friendsUseCases.loadFriendsActivity();
  return {
    feed: { store: feedStore, useCases: feedUseCases },
    friends: { store: friendsStore, useCases: friendsUseCases },
    dispose: () => {
      disposeFeed();
      disposeFriends();
    },
  };
}
