import {
  REALTIME_COMMANDS,
  REALTIME_EVENTS,
  realtimeAckSchema,
  type RealtimeAck,
  type RealtimeCommandName,
  type RealtimeCommandRequest,
  type RealtimeCommandResponse,
  type RealtimeEventName,
  type RealtimeEventPayload,
} from '@riftroom/contracts';
import { backoffDelay, DEFAULT_BACKOFF, type Backoff } from './backoff';
import type { RealtimeSocket } from './realtime-socket';

/**
 * - `idle` — not wanted (a guest, the demo, signed out): no connection, no attempt;
 * - `connecting` — the first attempt of this sign-in;
 * - `online` — connected;
 * - `reconnecting` — lost, the next attempt is scheduled (backoff with jitter) or running;
 * - `refused` — the server refused the session: no retry until the session changes (Auth reads it again).
 */
export type RealtimeStatus = 'idle' | 'connecting' | 'online' | 'reconnecting' | 'refused';

export interface RealtimeTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const SYSTEM_TIMERS: RealtimeTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** How long a command waits for its ack. */
export const COMMAND_TIMEOUT_MS = 5_000;
/**
 * The server closed the connection without ending the session (a revoked or rechecked session always sends
 * `session.ended` first): in practice an API instance shutting down — a deploy or a restart, when ALL its clients lose
 * the connection at the same moment. The first attempt is spread evenly over this window (full jitter), then the
 * usual backoff follows: no reconnection storm (ROADMAP Stage 7 risk).
 */
export const SERVER_DISCONNECT_SPREAD_MS = 5_000;

export interface RealtimeClientOptions {
  /** The one socket of this tab (created once by the composition root). */
  readonly socket: RealtimeSocket;
  /**
   * Development guard of rule F6: a second live client in this page throws instead of silently opening a second
   * connection (the composition root turns it on outside tests; a disposed client — HMR — does not count).
   */
  readonly singleton?: boolean;
  readonly backoff?: Backoff;
  readonly random?: () => number;
  readonly timers?: RealtimeTimers;
}

/** What a (re)connection hook learns. */
export interface ConnectionInfo {
  /** False for the first connection after start(), true for every one after a loss. */
  readonly reconnect: boolean;
}

/**
 * The ONE realtime connection of a tab (ARCHITECTURE §9.1, rule F6: created only by app/composition, outside React —
 * so navigation, moving widgets and re-renders can never open a second one). Modules get typed channels through ports:
 * `command` (an ack, never an exception), `on` (server events checked against their contract), and `onConnect` hooks
 * to resubscribe and catch up after a reconnect (§9.3: the server state never depends on missed events).
 *
 * Policy: connect while wanted (`start`), with exponential backoff and jitter after a loss; a session the server
 * refuses (`UNAUTHENTICATED`) or ends (`session.ended`) is not retried — `onSessionEnded` tells the composition root,
 * which asks Auth to read the session again (and calls `start` anew for a new session).
 */
export interface RealtimeClient {
  status(): RealtimeStatus;
  subscribeStatus(listener: (status: RealtimeStatus) => void): () => void;
  /** Wants a connection (a signed-in, verified account). Idempotent. */
  start(): void;
  /** No connection any more (signed out, another account). Idempotent. */
  stop(): void;
  command<E extends RealtimeCommandName>(name: E, payload: RealtimeCommandRequest<E>): Promise<RealtimeAck<RealtimeCommandResponse<E>>>;
  on<E extends RealtimeEventName>(name: E, listener: (payload: RealtimeEventPayload<E>) => void): () => void;
  /** Every successful connection: resubscribe, resync. */
  onConnect(hook: (info: ConnectionInfo) => void): () => void;
  /** The server refused or ended this session. */
  onSessionEnded(hook: () => void): () => void;
  dispose(): void;
}

/** Live clients created with `singleton: true` (rule F6 guard). */
let liveSingletons = 0;

export class SecondRealtimeClientError extends Error {
  constructor() {
    super('RIFTROOM: a second RealtimeClient in one tab (rule F6) — the composition root creates the only one');
    this.name = 'SecondRealtimeClientError';
  }
}

export function createRealtimeClient({ socket, singleton = false, backoff = DEFAULT_BACKOFF, random = Math.random, timers = SYSTEM_TIMERS }: RealtimeClientOptions): RealtimeClient {
  if (singleton) {
    if (liveSingletons > 0) throw new SecondRealtimeClientError();
    liveSingletons += 1;
  }
  let status: RealtimeStatus = 'idle';
  let wanted = false;
  let disposed = false;
  let attempt = 0;
  let connections = 0;
  let retry: unknown = null;
  let sessionEnded = false;
  const statusListeners = new Set<(status: RealtimeStatus) => void>();
  const eventListeners = new Map<string, Set<(payload: never) => void>>();
  const connectHooks = new Set<(info: ConnectionInfo) => void>();
  const endedHooks = new Set<() => void>();

  const setStatus = (next: RealtimeStatus) => {
    if (status === next) return;
    status = next;
    for (const listener of statusListeners) listener(next);
  };
  const cancelRetry = () => {
    if (retry !== null) timers.clearTimeout(retry);
    retry = null;
  };
  const open = () => {
    retry = null;
    if (!wanted || disposed) return;
    setStatus(connections === 0 && attempt === 0 ? 'connecting' : 'reconnecting');
    socket.connect();
  };
  const scheduleRetry = (delayMs: number) => {
    cancelRetry();
    setStatus('reconnecting');
    retry = timers.setTimeout(open, delayMs);
  };
  const endSession = () => {
    if (sessionEnded) return;
    sessionEnded = true;
    for (const hook of endedHooks) hook();
  };

  socket.onConnect(() => {
    if (!wanted || disposed) {
      socket.disconnect();
      return;
    }
    const info: ConnectionInfo = { reconnect: connections > 0 };
    connections += 1;
    attempt = 0;
    setStatus('online');
    for (const hook of connectHooks) hook(info);
  });

  socket.onDisconnect((reason) => {
    if (!wanted || disposed || reason === 'io client disconnect') return;
    if (sessionEnded) {
      setStatus('refused');
      return;
    }
    if (reason === 'io server disconnect') {
      scheduleRetry(Math.round(random() * SERVER_DISCONNECT_SPREAD_MS));
      attempt += 1;
    } else scheduleRetry(backoffDelay(attempt++, random(), backoff));
  });

  socket.onConnectError((code) => {
    if (!wanted || disposed) return;
    if (code === 'UNAUTHENTICATED') {
      setStatus('refused');
      endSession();
      return;
    }
    // A store down, too many connections, the network, a refused upgrade: try again later.
    scheduleRetry(backoffDelay(attempt++, random(), backoff));
  });

  socket.onEvent((name, payload) => {
    if (name === 'session.ended') {
      endSession();
      return;
    }
    const listeners = eventListeners.get(name);
    if (!listeners || !Object.hasOwn(REALTIME_EVENTS, name)) return;
    const parsed = REALTIME_EVENTS[name as RealtimeEventName].safeParse(payload);
    if (!parsed.success) return;
    for (const listener of listeners) listener(parsed.data as never);
  });

  return {
    status: () => status,
    subscribeStatus(listener) {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    start() {
      if (disposed || wanted) return;
      wanted = true;
      sessionEnded = false;
      attempt = 0;
      connections = 0;
      open();
    },
    stop() {
      if (!wanted) return;
      wanted = false;
      cancelRetry();
      socket.disconnect();
      setStatus('idle');
    },
    async command(name, payload) {
      if (status !== 'online') return { ok: false, code: 'UNAVAILABLE' };
      const { request, response } = REALTIME_COMMANDS[name];
      const checked = request.safeParse(payload);
      if (!checked.success) return { ok: false, code: 'INVALID_PAYLOAD' };
      let answer: unknown;
      try {
        answer = await socket.request(name, checked.data, COMMAND_TIMEOUT_MS);
      } catch {
        return { ok: false, code: 'UNAVAILABLE' };
      }
      const ack = realtimeAckSchema(response).safeParse(answer);
      return ack.success ? (ack.data as RealtimeAck<RealtimeCommandResponse<typeof name>>) : { ok: false, code: 'INTERNAL' };
    },
    on(name, listener) {
      const listeners = eventListeners.get(name) ?? new Set();
      eventListeners.set(name, listeners);
      listeners.add(listener as (payload: never) => void);
      return () => listeners.delete(listener as (payload: never) => void);
    },
    onConnect(hook) {
      connectHooks.add(hook);
      return () => connectHooks.delete(hook);
    },
    onSessionEnded(hook) {
      endedHooks.add(hook);
      return () => endedHooks.delete(hook);
    },
    dispose() {
      if (disposed) return;
      wanted = false;
      disposed = true;
      if (singleton) liveSingletons -= 1;
      cancelRetry();
      statusListeners.clear();
      eventListeners.clear();
      connectHooks.clear();
      endedHooks.clear();
      socket.dispose();
      status = 'idle';
    },
  };
}
