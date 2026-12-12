import { HealthResponseSchema } from '@riftroom/contracts';
import { createLocalClock, createServerClock } from '../../platform/clock/server-clock';
import { createHttpClient } from '../../platform/http/http-client';
import { createRealtimeClient } from '../../platform/realtime/realtime-client';
import { createBrowserStorage, createMemoryStorage } from '../../platform/storage/key-value-storage';
import { createSurfacePathValidator, workspaceRoutePatterns } from '../../modules/workspace';
import {
  createRouterSurfaceNavigator,
  createStorageLayoutPreferences,
} from '../../modules/workspace/infrastructure';
import type { LayoutPreferencesPort } from '../../modules/workspace/application/ports/layout-preferences.port';
import type { SurfaceNavigatorPort } from '../../modules/workspace/application/ports/surface-navigator.port';
import { createWorkspaceModule } from '../../modules/workspace/workspace.module';
import type { AuthApiPort } from '../../modules/auth';
import { createAuthModule } from '../../modules/auth/auth.module';
import type { ChatApiPort } from '../../modules/chat';
import { createChatModule } from '../../modules/chat/chat.module';
import type { MusicApiPort, PlaybackSessionPort } from '../../modules/music';
import { createMusicModule, createMusicPlayerModule, type MusicModule } from '../../modules/music/music.module';
import { createPlaybackModule } from '../../modules/playback/playback.module';
import type { FeedPort, FriendsActivityPort } from '../../modules/social';
import { createSocialModule } from '../../modules/social/social.module';
import { createAppRouter, type AppHistory, type AppRouter } from '../router/create-app-router';
import { createAppRoutes } from '../router/routes';
import { dockableDefinitions, dockableRouteCopy, preloadDockableSurfaces } from '../workspace/dockables';
import type { AppAdapters } from './adapters';
import { bindMusicToSession } from './music-session';
import { createNowPlayingFromMusic } from './now-playing';
import { bindRealtimeToSession } from './realtime-session';
import { createViewerFromAuth } from './viewer';
import type { AppConfig } from './app-config';
import type { AppDependencies } from './dependencies';

export type { AppAdapters } from './adapters';
export type { AppConfig } from './app-config';
export type { AppDependencies } from './dependencies';

export interface CreateAppOptions {
  /** Outbound adapters of the modules — required, never defaulted (no demo by accident, rule F9). */
  adapters: AppAdapters;
  /** Replace individual dependencies (tests, in-memory runs). */
  overrides?: Partial<AppDependencies>;
  /** `browser` in the app; `memory` in tests (initial entries = deep links). */
  history?: AppHistory;
}

export interface RiftroomApp {
  readonly dependencies: AppDependencies;
  readonly router: AppRouter;
  /** Closes the realtime connection, stops the Auth, Workspace, Chat, Music, Playback and Social modules, the adapters (the demo's playback session) and the router, aborts requests. Idempotent. */
  dispose(): void;
}

/**
 * Composition root of the web app — the only place where implementations are chosen and wired.
 * Called exactly once in main.tsx, outside the React tree, so nothing here is re-created by a
 * re-render. Modules (from Stage 4 PR B) never import this file (rule F3).
 */
export function createApp(config: AppConfig, { adapters, overrides = {}, history = { kind: 'browser' } }: CreateAppOptions): RiftroomApp {
  const lifetime = new AbortController();
  const http = overrides.http ?? createHttpClient({ baseUrl: config.apiBaseUrl, fetch: config.fetch, signal: lifetime.signal });
  const storage =
    overrides.storage ?? (typeof window === 'undefined' ? createMemoryStorage() : createBrowserStorage(safeLocalStorage()));

  // Routing: the Workspace surfaces come from the registered dockables (one source of paths).
  const routes = createAppRoutes({
    patterns: workspaceRoutePatterns(dockableDefinitions),
    isSurfacePath: createSurfacePathValidator(dockableDefinitions),
    copy: dockableRouteCopy,
    preloadSurfaces: preloadDockableSurfaces,
  });
  const router = createAppRouter(history, routes);

  // Workspace module: ports bound to adapters here and nowhere else (typed — rule L7).
  const navigator: SurfaceNavigatorPort = createRouterSurfaceNavigator(router);
  const layoutPreferences: LayoutPreferencesPort = createStorageLayoutPreferences(storage);
  const workspace = overrides.workspace
    ? { ...overrides.workspace, dispose: () => {} }
    : createWorkspaceModule({ dockables: dockableDefinitions, navigator, preferences: layoutPreferences });

  // Auth module: its API port is bound to the adapter chosen by the caller (typed — rule L7). It
  // starts restoring the previous session at once, before anything renders — one source of truth for
  // who is signed in. Signing in is never required: every Workspace route stays open to guests.
  const authApi: AuthApiPort = adapters.authApi;
  const auth = overrides.auth ? { ...overrides.auth, dispose: () => {} } : createAuthModule({ api: authApi, signals: adapters.authSignals });

  // Chat module: its API port is bound to the adapter chosen by the caller (typed — rule L7).
  const chatApi: ChatApiPort = adapters.chatApi;
  const chat = overrides.chat ? { ...overrides.chat, dispose: () => {} } : createChatModule({ api: chatApi });

  // Music module. In the demo: a fixed queue and a session without sound, both the caller's. Otherwise (Stage 8) the
  // Playback module: the tab's ONE PlaybackEngine, created here and nowhere else (rule F6), outside React — no render,
  // route or moved widget can restart the sound.
  const playback =
    'player' in adapters
      ? createPlaybackModule({
          resolver: adapters.player.resolver,
          drivers: adapters.player.drivers,
          singleton: import.meta.env.DEV && import.meta.env.MODE !== 'test',
        })
      : null;
  const createMusic = (): MusicModule => {
    if ('player' in adapters) {
      if (!playback) throw new Error('RIFTROOM: the Playback module is missing');
      // 401 from the library: Auth reads the session again and decides; the binding below follows it.
      const onSignedOut = () => void auth.useCases.refreshSession();
      return createMusicPlayerModule({ library: adapters.player.library, controls: playback.controls, onSignedOut });
    }
    const musicApi: MusicApiPort = adapters.musicApi;
    const playbackSession: PlaybackSessionPort = adapters.playbackSession;
    return createMusicModule({ api: musicApi, playback: playbackSession });
  };
  const music = overrides.music ? { ...overrides.music, dispose: () => {} } : createMusic();
  const unbindMusic = bindMusicToSession({ auth, music });

  // Social module (Feed, composer, Friends Activity): ports bound to the caller's adapters (typed — L7).
  // The composer's "current track" comes from Music and its author from Auth, through ports built
  // here, so Social stays independent of both (F2): the signed-in demo profile, or the guest.
  const feedApi: FeedPort = adapters.feedApi;
  const friendsApi: FriendsActivityPort = adapters.friendsApi;
  const social = overrides.social
    ? { ...overrides.social, dispose: () => {} }
    : createSocialModule({ feed: feedApi, friends: friendsApi, viewer: createViewerFromAuth(auth), nowPlaying: createNowPlayingFromMusic(music) });

  // Realtime (Stage 7): the tab's ONE connection, created here and nowhere else (rule F6, check-singletons), outside
  // React — so a route change, a moved widget or a re-render cannot open a second socket. Only an adapter set with a
  // server provides a socket (the local-API set); the demo has none and keeps the local clock.
  const realtime = adapters.realtimeSocket
    ? createRealtimeClient({ socket: adapters.realtimeSocket(), singleton: import.meta.env.DEV && import.meta.env.MODE !== 'test' })
    : null;
  const clock = realtime
    ? createServerClock({
        ping: async () => {
          const ack = await realtime.command('time.ping', {});
          return ack.ok ? ack.data.serverTime : null;
        },
      })
    : createLocalClock();
  const unbindRealtime = realtime ? bindRealtimeToSession({ auth, realtime, clock }) : () => undefined;

  const dependencies: AppDependencies = {
    http,
    storage,
    api: overrides.api ?? { health: () => http.getJson('/api/health', HealthResponseSchema) },
    auth,
    workspace,
    chat,
    music,
    social,
    realtime,
    clock,
  };

  let disposed = false;

  return {
    dependencies,
    router,
    dispose() {
      if (disposed) return;
      disposed = true;
      unbindRealtime();
      unbindMusic();
      realtime?.dispose();
      clock.dispose();
      auth.dispose();
      workspace.dispose();
      chat.dispose();
      music.dispose();
      playback?.dispose();
      social.dispose();
      adapters.dispose();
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
