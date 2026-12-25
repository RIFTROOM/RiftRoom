import { createDemoAuthApi, type DemoSessionStorage } from '../../modules/auth/infrastructure/demo';
import { createDemoChatApi } from '../../modules/chat/infrastructure/demo';
import { createDemoMusicLibrary, DEMO_START } from '../../modules/music/infrastructure/demo';
import { createDemoResolver, createSilentDriver, DEMO_PROVIDER } from '../../modules/playback/infrastructure/demo';
import { createDemoPlaylists } from '../../modules/playlists/infrastructure/demo';
import { createDemoFeed, createDemoFriendsActivity } from '../../modules/social/infrastructure/demo';
import { createBrowserStorage, createMemoryStorage } from '../../platform/storage/key-value-storage';
import type { AppAdapters } from './adapters';

export { silentDriverLifecycle } from '../../modules/playback/infrastructure/demo';

export interface DemoAdapterOptions {
  /**
   * Where the demo session marker lives: this tab's `sessionStorage` (MVP.md) — a reload keeps the
   * demo session, closing the tab ends it. Tests pass an in-memory one.
   */
  readonly sessionStorage?: DemoSessionStorage;
  /** Simulated latency of the demo Auth calls, so the forms' loading states are real. */
  readonly authLatencyMs?: number;
  /** false — the demo player's time stands still while it "plays" (tests that compare positions). */
  readonly ticking?: boolean;
}

/** Simulated latency of the demo Auth calls in the app (not in tests). */
const DEMO_AUTH_LATENCY_MS = 300;

/**
 * The demo adapters — the only file outside the modules that may import `infrastructure/demo`
 * (rule F9a). The production build accepts it only in demo mode, `vite build --mode demo` (F9c).
 * In memory, nothing is sent anywhere, not realtime, nothing is audible; the demo session is the
 * only thing written to browser storage (sessionStorage, no secrets).
 */
export function createDemoAdapters({ sessionStorage = defaultSessionStorage(), authLatencyMs = DEMO_AUTH_LATENCY_MS, ticking = true }: DemoAdapterOptions = {}): AppAdapters {
  const library = createDemoMusicLibrary();
  return {
    ...createDemoContentAdapters(),
    authApi: createDemoAuthApi({ storage: sessionStorage, latencyMs: authLatencyMs }),
    music: {
      library,
      playlists: createDemoPlaylists(library.tracks),
      resolver: createDemoResolver(library.durations),
      drivers: { [DEMO_PROVIDER]: () => createSilentDriver({ ticking }) },
      open: DEMO_START,
    },
    dispose: () => undefined,
  };
}

/**
 * The demo content of the modules that have no backend yet — Chat, the Feed and Friends Activity. The local-API
 * composition (adapters.local-api.ts) pairs it with the real Auth and Music adapters.
 */
export function createDemoContentAdapters(): Pick<AppAdapters, 'chatApi' | 'feedApi' | 'friendsApi'> {
  return { chatApi: createDemoChatApi(), feedApi: createDemoFeed(), friendsApi: createDemoFriendsActivity() };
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
