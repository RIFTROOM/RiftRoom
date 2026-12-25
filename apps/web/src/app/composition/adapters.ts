import type { AuthApiPort, AuthSignalsPort } from '../../modules/auth';
import type { ChatApiPort } from '../../modules/chat';
import type { MusicLibraryPort } from '../../modules/music';
import type { DriverFactories, PlaybackResolver, SoundProcessor } from '../../modules/playback';
import type { PlaylistLibraryPort } from '../../modules/playlists';
import type { FeedPort, FriendsActivityPort } from '../../modules/social';
import type { RealtimeSocket } from '../../platform/realtime/realtime-socket';

/**
 * Outbound adapters of the frontend modules, chosen explicitly by whoever creates the app. There is
 * no default: a production composition never gets demo infrastructure by accident (rule F9). Two sets:
 * the demo one (adapters.demo.ts — no server at all) and, for local development only, the local-API one
 * (adapters.local-api.ts — Auth and Music over the API, Chat and the Feed still demo; Stages 6.7 and 8, opt-in).
 *
 * Ownership: `createApp` takes the set over and calls `dispose()` once, when the app is disposed —
 * never on a move or a re-render (ADR-0006).
 */
export interface AppAdapters extends AppContentAdapters {
  readonly music: MusicAdapters;
}

/**
 * `createApp` builds the tab's one PlaybackEngine from these — also in the demo, where only the driver differs: it counts
 * the time and makes no sound.
 */
export interface MusicAdapters {
  readonly library: MusicLibraryPort;
  readonly playlists: PlaylistLibraryPort;
  readonly resolver: PlaybackResolver;
  readonly drivers: DriverFactories;
  /** The equalizer in front of the drivers' sound; none — the settings can be tried, nothing is processed. */
  readonly soundProcessor?: SoundProcessor;
  /**
   * The library belongs to this tab and not to an account (the demo): it is open from the start, for guests too, with
   * this queue — in place and silent.
   */
  readonly open?: { readonly trackIds: readonly string[]; readonly positionMs: number };
}

export interface AppContentAdapters {
  /** Sign-in, registration, the session (demo: a local demo profile in this tab; local API: HTTP + HttpOnly cookie). */
  readonly authApi: AuthApiPort;
  /** Other tabs / the tab coming back → Auth reads the session again (the local-API set; the demo needs none). */
  readonly authSignals?: AuthSignalsPort;
  readonly chatApi: ChatApiPort;
  /** Posts of the Feed (the D-15 app shell: demo; the Social backend later). */
  readonly feedApi: FeedPort;
  /** What friends are up to — a snapshot for the context panel (demo; presence service later). */
  readonly friendsApi: FriendsActivityPort;
  /**
   * The tab's one realtime connection (Stage 7, the local-API set only): `createApp` calls it ONCE and hands the socket
   * to the RealtimeClient. The demo has none — nothing in the demo leaves the browser.
   */
  readonly realtimeSocket?: () => RealtimeSocket;
  /** Releases what the set holds (the tab signals). Idempotent. */
  dispose(): void;
}
