import { createHttpAuthApi, type AuthFetch } from '../../modules/auth/infrastructure/http';
import { createTabSignals } from '../../platform/browser/tab-signals';
import type { AppAdapters } from './adapters';
import { createDemoContentAdapters } from './adapters.demo';

export interface LocalApiAdapterOptions {
  /** The network (tests pass a fake). */
  readonly fetch?: AuthFetch;
  /** Empty: same origin (`/api`, the Vite proxy to the local API). */
  readonly baseUrl?: string;
  /** Where the tab signals live (tests pass none: no cross-tab signals). */
  readonly window?: Window;
}

/**
 * The local-API set (Stage 6.7) — chosen ONLY by main.tsx under `vite` development with
 * VITE_RIFTROOM_AUTH_HTTP=enabled (`import.meta.env.DEV` is false in every build, so a production bundle never
 * contains it — the production guard of AUTH_LOGIN.md: real auth is not enabled in production). Auth goes to the
 * API over same-origin `/api` with its HttpOnly cookie; Chat, Music and the Feed stay demo data (no backend yet).
 * Nothing falls back to the demo Auth when the API answers 401 or 503: those are states, not reasons to switch.
 */
export function createLocalApiAdapters({ fetch = (input, init) => globalThis.fetch(input, init), baseUrl = '', window: target }: LocalApiAdapterOptions = {}): AppAdapters {
  const content = createDemoContentAdapters();
  const signals = target ? createTabSignals(target, 'riftroom:auth') : undefined;
  return {
    ...content,
    authApi: createHttpAuthApi({ fetch, baseUrl }),
    ...(signals ? { authSignals: signals } : {}),
    dispose() {
      signals?.dispose();
      content.dispose();
    },
  };
}
