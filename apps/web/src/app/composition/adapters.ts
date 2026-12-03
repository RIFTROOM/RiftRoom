import type { AuthApiPort } from '../../modules/auth';
import type { ChatApiPort } from '../../modules/chat';
import type { MusicApiPort, PlaybackSessionPort } from '../../modules/music';
import type { FeedPort, FriendsActivityPort } from '../../modules/social';

/**
 * Outbound adapters of the frontend modules, chosen explicitly by whoever creates the app. There is
 * no default: a production composition never gets demo infrastructure by accident (rule F9). Today
 * only the demo set exists (adapters.demo.ts); an HTTP set joins it with the backend (Stage 5+).
 *
 * Ownership: `createApp` takes the set over and calls `dispose()` once, when the app is disposed —
 * never on a move or a re-render (ADR-0006).
 */
export interface AppAdapters {
  /** Sign-in, registration, the session (demo: a local demo profile in this tab; HTTP + cookie with Stage 6). */
  readonly authApi: AuthApiPort;
  readonly chatApi: ChatApiPort;
  readonly musicApi: MusicApiPort;
  /** Posts of the Feed (the D-15 app shell: demo; the Social backend later). */
  readonly feedApi: FeedPort;
  /** What friends are up to — a snapshot for the context panel (demo; presence service later). */
  readonly friendsApi: FriendsActivityPort;
  /** One per app, outside React (later: an adapter over the PlaybackEngine, ADR-0004). */
  readonly playbackSession: PlaybackSessionPort;
  /** Releases what the set holds (the playback session). Idempotent. */
  dispose(): void;
}
