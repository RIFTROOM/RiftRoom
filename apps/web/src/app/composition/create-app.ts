import { HealthResponseSchema } from '@riftroom/contracts';
import { createHttpClient } from '../../platform/http/http-client';
import { createBrowserStorage, createMemoryStorage } from '../../platform/storage/key-value-storage';
import { createWorkspacePreview } from '../demo/workspace-preview';
import { createAppRouter, type AppHistory, type AppRouter } from '../router/create-app-router';
import type { AppConfig } from './app-config';
import type { AppDependencies } from './dependencies';

export type { AppConfig } from './app-config';
export type { AppDependencies } from './dependencies';

export interface CreateAppOptions {
  /** Replace individual dependencies (tests, in-memory runs). */
  overrides?: Partial<AppDependencies>;
  /** `browser` in the app; `memory` in tests (initial entries = deep links). */
  history?: AppHistory;
}

export interface RiftroomApp {
  readonly dependencies: AppDependencies;
  readonly router: AppRouter;
  /** Stops the router and aborts in-flight requests. Idempotent. */
  dispose(): void;
}

/**
 * Composition root of the web app — the only place where implementations are chosen and wired.
 * Called exactly once in main.tsx, outside the React tree, so nothing here is re-created by a
 * re-render. Modules (from Stage 4 PR B) never import this file (rule F3).
 */
export function createApp(config: AppConfig, { overrides = {}, history = { kind: 'browser' } }: CreateAppOptions = {}): RiftroomApp {
  const lifetime = new AbortController();
  const http = overrides.http ?? createHttpClient({ baseUrl: config.apiBaseUrl, fetch: config.fetch, signal: lifetime.signal });
  const storage =
    overrides.storage ?? (typeof window === 'undefined' ? createMemoryStorage() : createBrowserStorage(safeLocalStorage()));

  const dependencies: AppDependencies = {
    http,
    storage,
    api: overrides.api ?? { health: () => http.getJson('/api/health', HealthResponseSchema) },
    workspacePreview: overrides.workspacePreview ?? createWorkspacePreview(),
  };

  const router = createAppRouter(history);
  let disposed = false;

  return {
    dependencies,
    router,
    dispose() {
      if (disposed) return;
      disposed = true;
      router.dispose();
      lifetime.abort();
    },
  };
}

/** Reading `window.localStorage` itself can throw (blocked site data). */
function safeLocalStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
