import type { HealthResponse } from '@riftroom/contracts';
import type { HttpClient } from '../../platform/http/http-client';
import type { KeyValueStorage } from '../../platform/storage/key-value-storage';
import type { WorkspaceApi } from '../../modules/workspace';
import type { FakePlaybackEngine } from '../demo/fake-playback-engine';
import type { WorkspacePreview } from '../demo/workspace-preview';
import type { ChatSession } from '../workspace/chat-session';

/**
 * Everything the React tree may use, assembled once by `createApp` and handed down through
 * `AppProviders`. Typed explicitly: swapping an implementation (tests, demo, a future module) is a
 * compile-time contract, not a runtime lookup — there is no DI container (ADR-0001).
 *
 * Modules join the platform services here (`workspace` since Stage 4 PR B; `auth`, `chat`,
 * `music` … later); screens read them through the same provider.
 */
export interface AppDependencies {
  readonly http: HttpClient;
  /** Non-secret preferences (Web Storage with an in-memory fallback). */
  readonly storage: KeyValueStorage;
  readonly api: {
    readonly health: () => Promise<HealthResponse>;
  };
  /** The Workspace module: layout state and move / navigation use cases. */
  readonly workspace: WorkspaceApi;
  /** Demo data for the Dock widgets until the Chat / Music modules exist (Stage 4.3). */
  readonly workspacePreview: WorkspacePreview;
  /** Chat UI session outside React: drafts and search survive moves (ADR-0006). */
  readonly chatSession: ChatSession;
  /** Test stand-in for the future PlaybackEngine: one per app, outside React, no audio. */
  readonly fakePlayback: FakePlaybackEngine;
}
