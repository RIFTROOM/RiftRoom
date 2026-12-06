import { createDemoAuthApi, type DemoSessionStorage } from '../../modules/auth/infrastructure/demo';
import { createDemoChatApi } from '../../modules/chat/infrastructure/demo';
import { createDemoMusicApi, createFakePlaybackEngine, type FakePlaybackEngine } from '../../modules/music/infrastructure/demo';
import { createDemoFeed, createDemoFriendsActivity } from '../../modules/social/infrastructure/demo';
import { createBrowserStorage, createMemoryStorage } from '../../platform/storage/key-value-storage';
import type { AppAdapters } from './adapters';

export { fakePlaybackEngineLifecycle, type FakePlaybackEngine } from '../../modules/music/infrastructure/demo';

/** The demo set, typed so tests can observe the demo playback session (identity, listeners). */
export interface DemoAdapters extends AppAdapters {
  readonly playbackSession: FakePlaybackEngine;
}

export interface DemoAdapterOptions {
  /**
   * Where the demo session marker lives: this tab's `sessionStorage` (MVP.md) — a reload keeps the
   * demo session, closing the tab ends it. Tests pass an in-memory one.
   */
  readonly sessionStorage?: DemoSessionStorage;
  /** Simulated latency of the demo Auth calls, so the forms' loading states are real. */
  readonly authLatencyMs?: number;
}

/** Simulated latency of the demo Auth calls in the app (not in tests). */
const DEMO_AUTH_LATENCY_MS = 300;

/**
 * The demo adapters — the only file outside the modules that may import `infrastructure/demo`
 * (rule F9a). The production build accepts it only in demo mode, `vite build --mode demo` (F9c).
 * In memory, nothing is sent anywhere, not realtime, nothing is audible; the demo session is the
 * only thing written to browser storage (sessionStorage, no secrets).
 */
export function createDemoAdapters({ sessionStorage = defaultSessionStorage(), authLatencyMs = DEMO_AUTH_LATENCY_MS }: DemoAdapterOptions = {}): DemoAdapters {
  return { ...createDemoContentAdapters(), authApi: createDemoAuthApi({ storage: sessionStorage, latencyMs: authLatencyMs }) };
}

/**
 * The demo content without Auth — Chat, Music, the Feed, Friends Activity and the playback session. The local-API
 * composition (adapters.local-api.ts) pairs it with the real Auth adapter: those modules have no backend yet.
 */
export function createDemoContentAdapters(): Omit<DemoAdapters, 'authApi'> {
  const playbackSession = createFakePlaybackEngine();
  return {
    chatApi: createDemoChatApi(),
    musicApi: createDemoMusicApi(),
    feedApi: createDemoFeed(),
    friendsApi: createDemoFriendsActivity(),
    playbackSession,
    dispose: () => playbackSession.dispose(),
  };
}

/** `riftroom:`-namespaced sessionStorage; reading `window.sessionStorage` itself can throw (blocked site data). */
function defaultSessionStorage(): DemoSessionStorage {
  if (typeof window === 'undefined') return createMemoryStorage();
  let storage: Storage | undefined;
  try {
    storage = window.sessionStorage;
  } catch {
    storage = undefined;
  }
  return createBrowserStorage(storage);
}
