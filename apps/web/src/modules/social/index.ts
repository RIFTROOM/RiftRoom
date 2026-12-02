// Public API of the Social module (PROJECT_STRUCTURE §2.1) — today the Feed foundation (D-15 app shell).
// The factory (social.module.ts) and the adapters (infrastructure/**) are wired by the composition
// root alone (rules F3b, F9).
export type { Post, PostAttachment, PostId, PostOrigin } from './domain/post';
export type { FeedPort } from './application/ports/feed.port';
export type { SocialModuleApi } from './application/social-api';
export type { FeedState } from './application/state/feed-store';
export { SocialProvider } from './presentation/SocialProvider';

/** The Feed surface is a lazy chunk, loaded together with the Workspace view. */
export const loadFeedSurface = () => import('./presentation/FeedSurface');
