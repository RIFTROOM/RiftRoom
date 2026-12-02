import type { FeedStore } from './state/feed-store';
import type { FeedUseCases } from './use-cases/feed-use-cases';

/** What the rest of the app (presentation, providers) may use from the Social module. */
export interface SocialModuleApi {
  readonly feed: {
    readonly store: FeedStore;
    readonly useCases: Omit<FeedUseCases, 'dispose'>;
  };
}
