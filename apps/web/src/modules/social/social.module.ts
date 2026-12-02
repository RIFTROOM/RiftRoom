import type { FeedPort } from './application/ports/feed.port';
import type { SocialModuleApi } from './application/social-api';
import { createFeedStore } from './application/state/feed-store';
import { createFeedUseCases } from './application/use-cases/feed-use-cases';

export interface SocialModuleDeps {
  readonly feed: FeedPort;
}

export interface SocialModule extends SocialModuleApi {
  /** Drops late results; the module holds no subscriptions or timers. Idempotent. */
  dispose(): void;
}

/**
 * Factory of the Social module (the Feed foundation of the D-15 app shell) — called once by the composition
 * root (rule F3b), outside React. It starts loading the Feed right away.
 */
export function createSocialModule({ feed }: SocialModuleDeps): SocialModule {
  const store = createFeedStore();
  const { dispose, ...useCases } = createFeedUseCases({ api: feed, store });
  void useCases.loadFeed();
  return { feed: { store, useCases }, dispose };
}
