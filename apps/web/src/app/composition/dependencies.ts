import type { HealthResponse } from '@riftroom/contracts';
import type { HttpClient } from '../../platform/http/http-client';
import type { KeyValueStorage } from '../../platform/storage/key-value-storage';
import type { WorkspacePreview } from '../demo/workspace-preview';

/**
 * Everything the React tree may use, assembled once by `createApp` and handed down through
 * `AppProviders`. Typed explicitly: swapping an implementation (tests, demo, a future module) is a
 * compile-time contract, not a runtime lookup — there is no DI container (ADR-0001).
 *
 * Stage 4 PR B+ adds the modules here (`workspace`, then `auth`, `chat`, `music` …) next to the
 * platform services; screens will read them through the same provider.
 */
export interface AppDependencies {
  readonly http: HttpClient;
  /** Non-secret preferences (Web Storage with an in-memory fallback). */
  readonly storage: KeyValueStorage;
  readonly api: {
    readonly health: () => Promise<HealthResponse>;
  };
  /** Demo data for the Dock widgets until the Chat / Music modules exist (Stage 4.3). */
  readonly workspacePreview: WorkspacePreview;
}
