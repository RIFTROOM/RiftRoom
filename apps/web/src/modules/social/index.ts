// Public API of the Social module (PROJECT_STRUCTURE §2.1) — today the Feed foundation (D-15 app shell).
// The factory (social.module.ts) and the adapters (infrastructure/**) are wired by the composition
// root alone (rules F3b, F9).
export type { Post, PostAttachment, PostId, PostOrigin } from './domain/post';
export type { ComposerAttachment, Viewer } from './domain/composer';
export type { FriendActivity, FriendStatus, Presence } from './domain/friends';
export type { FeedPort } from './application/ports/feed.port';
export type { FriendsActivityPort } from './application/ports/friends-activity.port';
export type { NowPlayingPort } from './application/ports/now-playing.port';
export type { ViewerPort } from './application/ports/viewer.port';
export type { SocialModuleApi } from './application/social-api';
export type { FeedState } from './application/state/feed-store';
export { SocialProvider } from './presentation/SocialProvider';

/** Friends Activity for the context panel — a lazy chunk, loaded with the Workspace view. */
export const loadFriendsActivity = () => import('./presentation/FriendsActivitySurface');

/** The Feed surface is a lazy chunk, loaded together with the Workspace view. */
export const loadFeedSurface = () => import('./presentation/FeedSurface');
