import type { HealthResponse } from '@riftroom/contracts';
import type { ServerClock } from '../../platform/clock/server-clock';
import type { HttpClient } from '../../platform/http/http-client';
import type { RealtimeClient } from '../../platform/realtime/realtime-client';
import type { KeyValueStorage } from '../../platform/storage/key-value-storage';
import type { AuthModuleApi } from '../../modules/auth';
import type { ChatModuleApi } from '../../modules/chat';
import type { MusicModuleApi } from '../../modules/music';
import type { SocialModuleApi } from '../../modules/social';
import type { WorkspaceApi } from '../../modules/workspace';

/**
 * Everything the React tree may use, assembled once by `createApp` and handed down through
 * `AppProviders`. Typed explicitly: swapping an implementation (tests, demo, a future module) is a
 * compile-time contract, not a runtime lookup — there is no DI container (ADR-0001).
 *
 * Modules join the platform services here (`workspace` since Stage 4 PR B, `chat` since PR D1,
 * `music` since PR D2, `social` (the Feed) since the D-15 app shell, `auth` since Stage 4.6); screens
 * read them through the same provider.
 */
export interface AppDependencies {
  readonly http: HttpClient;
  /** Non-secret preferences (Web Storage with an in-memory fallback). */
  readonly storage: KeyValueStorage;
  readonly api: {
    readonly health: () => Promise<HealthResponse>;
  };
  /** The Auth module: the one source of truth about the session (demo profile or guest) and its use cases. */
  readonly auth: AuthModuleApi;
  /** The Workspace module: layout state and move / navigation use cases. */
  readonly workspace: WorkspaceApi;
  /** The Chat module: conversations, messages, drafts and search outside React (ADR-0006). */
  readonly chat: ChatModuleApi;
  /** The Music module: queue and "liked" outside React, playback through its session port (ADR-0006). */
  readonly music: MusicModuleApi;
  /** The Social module — the demo Feed (posts, local publishing, likes, hiding) and Friends Activity. */
  readonly social: SocialModuleApi;
  /** The tab's ONE realtime connection (Stage 7) — null in the demo, which has no server. */
  readonly realtime: RealtimeClient | null;
  /** Room time (Stage 7.3): synced over `time.ping` with a connection; the local clock otherwise. */
  readonly clock: ServerClock;
}
