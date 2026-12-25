import { createHttpAuthApi, type AuthFetch } from '../../modules/auth/infrastructure/http';
import { createHttpMusic } from '../../modules/music/infrastructure/http';
import { createWebAudioProcessor } from '../../modules/playback/infrastructure/audio/web-audio-processor';
import { createHtmlAudioDriver } from '../../modules/playback/infrastructure/drivers/html-audio-driver';
import { createHttpPlaylists } from '../../modules/playlists/infrastructure/http';
import { createTabSignals } from '../../platform/browser/tab-signals';
import type { RealtimeSocket } from '../../platform/realtime/realtime-socket';
import { createSocketIoSocket } from '../../platform/realtime/socket-io-socket';
import type { AppAdapters } from './adapters';
import { createDemoContentAdapters } from './adapters.demo';
import { localMailbox } from './local-mailbox';

export interface LocalApiAdapterOptions {
  /** The network (tests pass a fake). */
  readonly fetch?: AuthFetch;
  /** Empty: same origin (`/api`, the Vite proxy to the local API). */
  readonly baseUrl?: string;
  /** Where the tab signals live (tests pass none: no cross-tab signals). */
  readonly window?: Window;
  /** The realtime socket (tests pass a fake); default: Socket.IO at same-origin `/ws`. */
  readonly realtimeSocket?: () => RealtimeSocket;
  /** Where the local mail catcher shows the letters; only a loopback address is taken (local-mailbox.ts). */
  readonly mailpitUrl?: string | undefined;
}

/**
 * The local-API set (Stage 6.7) — chosen ONLY by main.tsx under `vite` development with
 * VITE_RIFTROOM_AUTH_HTTP=enabled (`import.meta.env.DEV` is false in every build, so a production bundle never
 * contains it — the production guard of AUTH_LOGIN.md: real auth is not enabled in production). Auth goes to the
 * API over same-origin `/api` with its HttpOnly cookie, and so does Music (Stage 8): the account's library and playlists,
 * real audio through one `<audio>` element, with the equalizer in front of it once it is used. Chat and the Feed stay demo data (no backend yet).
 * Nothing falls back to the demo Auth when the API answers 401 or 503: those are states, not reasons to switch.
 * Realtime (Stage 7): one Socket.IO connection at same-origin `/ws` (the Vite proxy), only while an account is signed in.
 */
export function createLocalApiAdapters({
  fetch = (input, init) => globalThis.fetch(input, init),
  baseUrl = '',
  window: target,
  realtimeSocket = () => createSocketIoSocket({ url: baseUrl }),
  mailpitUrl,
}: LocalApiAdapterOptions = {}): AppAdapters {
  const signals = target ? createTabSignals(target, 'riftroom:auth') : undefined;
  const soundProcessor = createWebAudioProcessor();
  return {
    ...createDemoContentAdapters(),
    authApi: createHttpAuthApi({ fetch, baseUrl, localMailbox: localMailbox(mailpitUrl) }),
    music: {
      ...createHttpMusic({ fetch, baseUrl }),
      playlists: createHttpPlaylists({ fetch, baseUrl }),
      drivers: { 'local-audio': () => createHtmlAudioDriver(document, soundProcessor) },
      soundProcessor,
    },
    ...(signals ? { authSignals: signals } : {}),
    realtimeSocket,
    dispose: () => signals?.dispose(),
  };
}
