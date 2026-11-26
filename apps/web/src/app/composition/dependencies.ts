import type { HealthResponse } from '@riftroom/contracts';
import type { HttpClient } from '../../platform/http/http-client';
import type { KeyValueStorage } from '../../platform/storage/key-value-storage';
import type { ChatModuleApi } from '../../modules/chat';
import type { WorkspaceApi } from '../../modules/workspace';
import type { FakePlaybackEngine } from '../demo/fake-playback-engine';
import type { WorkspacePreview } from '../demo/workspace-preview';

/**
 * Everything the React tree may use, assembled once by `createApp` and handed down through
 * `AppProviders`. Typed explicitly: swapping an implementation (tests, demo, a future module) is a
 * compile-time contract, not a runtime lookup — there is no DI container (ADR-0001).
 *
 * Modules join the platform services here (`workspace` since Stage 4 PR B, `chat` since PR D1;
 * `auth`, `music` … later); screens read them through the same provider.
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
  /** The Chat module: conversations, messages, drafts and search outside React (ADR-0006). */
  readonly chat: ChatModuleApi;
  /** Demo data of the Music widget until the Music module exists (Stage 4.3). */
  readonly workspacePreview: WorkspacePreview;
  /** Test stand-in for the future PlaybackEngine: one per app, outside React, no audio. */
  readonly fakePlayback: FakePlaybackEngine;
}
