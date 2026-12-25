import { createDemoAuthApi, type DemoSessionStorage } from '../../modules/auth/infrastructure/demo';
import { createDemoChatApi } from '../../modules/chat/infrastructure/demo';
import { createDemoMusicLibrary, loadLocalMusic, type DemoMusicLibraryOptions } from '../../modules/music/infrastructure/demo';
import { createWebAudioProcessor } from '../../modules/playback/infrastructure/audio/web-audio-processor';
import { createDemoResolver } from '../../modules/playback/infrastructure/demo';
import { createHtmlAudioDriver } from '../../modules/playback/infrastructure/drivers/html-audio-driver';
import { createDemoPlaylists } from '../../modules/playlists/infrastructure/demo';
import { createDemoFeed, createDemoFriendsActivity, type DemoSong } from '../../modules/social/infrastructure/demo';
import { createBrowserStorage, createMemoryStorage } from '../../platform/storage/key-value-storage';
import type { AppAdapters, MusicAdapters } from './adapters';

export type { DemoTrack } from '../../modules/music/infrastructure/demo';

export interface DemoAdapterOptions {
  /**
   * Where the demo session marker lives: this tab's `sessionStorage` (MVP.md) — a reload keeps the
   * demo session, closing the tab ends it. Tests pass an in-memory one.
   */
  readonly sessionStorage?: DemoSessionStorage;
  /** Simulated latency of the demo Auth calls, so the forms' loading states are real. */
  readonly authLatencyMs?: number;
  /** The songs; by default those of the local folder (docs/implementation/LOCAL_MUSIC.md). */
  readonly music?: DemoMusicLibraryOptions;
  /** What plays them; by default the tab's `<audio>` with the equalizer. Tests have no sound and pass a clock instead. */
  readonly sound?: Pick<MusicAdapters, 'drivers' | 'soundProcessor'>;
  /** The queue the app starts with (tests); by default nothing plays until the listener chooses. */
  readonly open?: MusicAdapters['open'];
}

const NOTHING_YET: MusicAdapters['open'] = { trackIds: [], positionMs: 0 };

function htmlAudio(): Pick<MusicAdapters, 'drivers' | 'soundProcessor'> {
  const soundProcessor = createWebAudioProcessor();
  return { drivers: { 'local-audio': () => createHtmlAudioDriver(document, soundProcessor) }, soundProcessor };
}

/** Simulated latency of the demo Auth calls in the app (not in tests). */
const DEMO_AUTH_LATENCY_MS = 300;

/**
 * The demo adapters — the only file outside the modules that may import `infrastructure/demo`
 * (rule F9a). The production build accepts it only in demo mode, `vite build --mode demo` (F9c).
 * In memory, nothing is sent anywhere, not realtime; the demo session is the only thing written to browser storage
 * (sessionStorage, no secrets). The music is real: songs of a local folder, which the dev and preview servers offer.
 */
export function createDemoAdapters({
  sessionStorage = defaultSessionStorage(),
  authLatencyMs = DEMO_AUTH_LATENCY_MS,
  music = { load: loadLocalMusic },
  sound = htmlAudio(),
  open = NOTHING_YET,
}: DemoAdapterOptions = {}): AppAdapters {
  const library = createDemoMusicLibrary(music);
  // Posts and friends are only illustrations: without the library they simply name no music.
  const songs = async (): Promise<readonly DemoSong[]> => {
    const tracks = await library.tracks().catch(() => []);
    return tracks.map(({ track: { title, artists, coverUrl, durationMs } }) => ({ title, artist: artists.join(', '), durationMs, ...(coverUrl !== undefined && { coverUrl }) }));
  };
  return {
    ...createDemoContentAdapters(songs),
    authApi: createDemoAuthApi({ storage: sessionStorage, latencyMs: authLatencyMs }),
    music: {
      library,
      playlists: createDemoPlaylists(library.tracks),
      resolver: createDemoResolver(library.media),
      ...sound,
      open,
    },
    dispose: () => undefined,
  };
}

/**
 * The demo content of the modules that have no backend yet — Chat, the Feed and Friends Activity. The local-API
 * composition (adapters.local-api.ts) pairs it with the real Auth and Music adapters. `songs` — the music posts and friends
 * mention; none — they mention no music.
 */
export function createDemoContentAdapters(songs?: () => Promise<readonly DemoSong[]>): Pick<AppAdapters, 'chatApi' | 'feedApi' | 'friendsApi'> {
  return { chatApi: createDemoChatApi(), feedApi: createDemoFeed({ songs }), friendsApi: createDemoFriendsActivity({ songs }) };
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
