import { Inject, Injectable, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { createAdapter } from '@socket.io/redis-adapter';
import {
  REALTIME_COMMANDS,
  REALTIME_MAX_PAYLOAD_BYTES,
  REALTIME_PATH,
  realtimeRooms,
  type RealtimeAck,
  type RealtimeCommandName,
  type RealtimeErrorCode,
} from '@riftroom/contracts';
import type { Redis } from 'ioredis';
import { Server, type Socket } from 'socket.io';
import { EVENT_LOG, type EventLog } from '../../shared/event-log.js';
import { SESSION_VALIDATOR, type SessionValidator } from '../../shared/session-validator.js';
import type { SessionCookieConfig } from '../config/session-cookie-config.js';
import { readSessionToken } from '../http/session/session-cookie.js';
import { SESSION_COOKIE_CONFIG } from '../http/session/session.guard.js';
import { CommandRateLimit } from './command-rate-limit.js';
import { ConnectionRegistry } from './connection-registry.js';
import { handshakeRefusal, isAllowedOrigin } from './handshake.js';
import { REALTIME_BROKER, type RealtimeBroker } from './realtime-broker.js';
import { RealtimeHub, RealtimeUnavailableError, type RealtimeConnection } from './realtime-hub.js';
import { REALTIME_OPTIONS, type RealtimeOptions } from './realtime-limits.js';
import { redisTimeMs } from './server-time.js';

/** What the server keeps about a socket: nothing beyond who and which session (socket.data crosses instances). */
interface SocketData {
  userId: string;
  sessionId: string;
}

type RealtimeSocket = Socket & { data: SocketData };

/** Prefix of the adapter's Redis channels. */
const ADAPTER_KEY = 'riftroom:ws';

/**
 * The Redis adapter does not handle the promises of its own Redis calls: it never awaits PUBLISH, nor the SUBSCRIBE /
 * PSUBSCRIBE it sends when created. A rejected one (Redis down, the connection closed at shutdown) would be an
 * unhandled rejection — which ends a Node process. These commands are wrapped so a failure is reported by name and
 * otherwise ignored: a lost PUBLISH is a lost broadcast (the client resyncs on reconnect), a SUBSCRIBE waits for the
 * connection anyway (the subscriber queues it, see createRedisPubSubClients) and fails only when the client closes.
 */
export function tolerantRedis(client: Redis, commands: readonly string[], onFailure: (command: string) => void): Redis {
  const wrapped = new Set(commands);
  return new Proxy(client, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') return value;
      const method = (value as (...args: unknown[]) => unknown).bind(target);
      if (typeof property !== 'string' || !wrapped.has(property)) return method;
      return (...args: unknown[]) => {
        const result = method(...args);
        return result instanceof Promise
          ? result.catch(() => {
              onFailure(property);
              return undefined;
            })
          : result;
      };
    },
  });
}

const PUBLISH_COMMANDS = ['publish'];
const SUBSCRIBE_COMMANDS = ['subscribe', 'psubscribe', 'unsubscribe', 'punsubscribe'];

/**
 * The Socket.IO server of the API (Stage 7.1, ARCHITECTURE §9.1, SECURITY §5), attached to Nest's HTTP server at
 * start-up:
 *
 * - `/ws`, transport `websocket` only (no long-polling → no sticky sessions), frames up to 64 KiB, no client bundle.
 * - Before the upgrade: the Origin must be allowlisted. At the handshake: the session cookie → SessionValidator (the
 *   same check as SessionGuard: verified, active accounts only), then the per-account connection limit. A refusal is
 *   `connect_error` with a code only; a store that cannot answer refuses (fail closed).
 * - The server joins the socket to `user:{userId}` and `session:{sessionId}`; a client never chooses a room.
 * - Every client event is a command with an ack: schema-validated payload, per-socket rate limit, `{ ok, data | code }`.
 * - Every open socket's session is validated again every `sessionRecheckMs`; revocation disconnects at once (hub).
 * - The Redis adapter carries broadcasts and disconnects between instances.
 */
@Injectable()
export class RealtimeGateway implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private server: Server | null = null;
  /** The session token of each local socket, for the periodic recheck. Memory only; never logged, never in socket.data. */
  private readonly tokens = new Map<string, string>();
  /**
   * Handshakes that passed (token checked, a slot taken in the connection limit) whose socket is not connected yet.
   * A client that leaves in between never reaches `connection` nor `disconnect` (socket.io drops such a socket after
   * the middleware): its entry is keyed weakly by the socket, so its token goes with it, and its slot is released at
   * once when its connection closes (`abandon`) — the lease in Redis only bounds a slot whose release failed.
   */
  private readonly admitted = new WeakMap<RealtimeSocket, { readonly token: string; readonly slot: RealtimeConnection }>();
  private readonly sockets = new Map<string, RealtimeSocket>();
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly startTimers: NodeJS.Timeout[] = [];
  private readonly registry: ConnectionRegistry;
  private readonly allowedOrigins: ReadonlySet<string>;

  constructor(
    @Inject(HttpAdapterHost) private readonly http: HttpAdapterHost,
    @Inject(RealtimeHub) private readonly hub: RealtimeHub,
    @Inject(SESSION_VALIDATOR) private readonly validator: SessionValidator,
    @Inject(SESSION_COOKIE_CONFIG) private readonly cookie: SessionCookieConfig,
    @Inject(REALTIME_BROKER) private readonly broker: RealtimeBroker,
    @Inject(REALTIME_OPTIONS) private readonly options: RealtimeOptions,
    @Inject(EVENT_LOG) private readonly log: EventLog,
  ) {
    const { limits } = options;
    this.registry = new ConnectionRegistry(broker.commands, () => hub.time.now(), limits.connectionLeaseMs, limits.maxConnectionsPerUser);
    this.allowedOrigins = new Set(options.allowedOrigins);
  }

  onApplicationBootstrap(): void {
    // The platform's own command: the room time (Stage 7.3).
    this.hub.handle('time.ping', () => ({ serverTime: this.hub.time.now() }));
    const server = new Server(this.http.httpAdapter.getHttpServer(), {
      path: REALTIME_PATH,
      transports: ['websocket'],
      allowUpgrades: false,
      serveClient: false,
      maxHttpBufferSize: REALTIME_MAX_PAYLOAD_BYTES,
      connectTimeout: 10_000,
      allowRequest: (request, callback) => callback(null, isAllowedOrigin(request.headers, this.allowedOrigins)),
    });
    const failed = (command: string) => this.log.warn('realtime.redis.command_failed', { command });
    server.adapter(
      createAdapter(tolerantRedis(this.broker.publisher, PUBLISH_COMMANDS, failed), tolerantRedis(this.broker.subscriber, SUBSCRIBE_COMMANDS, failed), {
        key: ADAPTER_KEY,
      }),
    );
    server.use((socket, next) => void this.authenticate(socket as RealtimeSocket).then(next));
    server.on('connection', (socket: RealtimeSocket) => this.accept(socket));
    this.server = server;
    this.hub.attach(server);

    const { limits } = this.options;
    this.calibrateAtStart(0);
    this.every(limits.clockCalibrationMs, () => this.calibrate());
    this.every(limits.connectionHeartbeatMs, () => this.registry.renew(this.connections()).catch(() => undefined));
    this.every(limits.sessionRecheckMs, () => this.recheckSessions());
  }

  /** Before Nest closes the HTTP server (which waits for open connections): close every local socket, then the engine. */
  beforeApplicationShutdown(): void {
    for (const timer of this.timers.splice(0)) clearInterval(timer);
    for (const timer of this.startTimers.splice(0)) clearTimeout(timer);
    const server = this.server;
    this.server = null;
    this.hub.attach(null);
    if (server === null) return;
    server.local.disconnectSockets(true);
    server.engine.close();
    // Unsubscribing waits for Redis; not awaited (Redis may be down) — RedisService closes the subscriber anyway.
    void Promise.resolve(server.of('/').adapter.close()).catch(() => undefined);
  }

  private every(ms: number, task: () => Promise<unknown>): void {
    const timer = setInterval(() => void task(), ms);
    timer.unref();
    this.timers.push(timer);
  }

  private async calibrate(): Promise<boolean> {
    const calibrated = await this.hub.time.calibrate(async () => redisTimeMs(await this.broker.commands.time()));
    if (!calibrated) this.log.warn('realtime.clock.calibration_failed');
    return calibrated;
  }

  /**
   * At start Redis is usually still connecting (commands fail fast): retry after 250 ms, 500 ms, … up to the regular
   * period until the first calibration succeeds; it is reported only once it keeps failing (from the 4th attempt).
   */
  private calibrateAtStart(attempt: number): void {
    if (this.server === null) return;
    void this.hub.time
      .calibrate(async () => redisTimeMs(await this.broker.commands.time()))
      .then((calibrated) => {
        if (calibrated || this.server === null) return;
        if (attempt >= 3) this.log.warn('realtime.clock.calibration_failed');
        const delay = Math.min(250 * 2 ** attempt, this.options.limits.clockCalibrationMs);
        const timer = setTimeout(() => this.calibrateAtStart(attempt + 1), delay);
        timer.unref();
        this.startTimers.push(timer);
      });
  }

  private connections(): RealtimeConnection[] {
    return [...this.sockets.values()].map((socket) => ({ socketId: socket.id, userId: socket.data.userId, sessionId: socket.data.sessionId }));
  }

  /** The handshake (namespace middleware): resolves to undefined (admitted) or the refusal. Never throws. */
  private async authenticate(socket: RealtimeSocket): Promise<Error | undefined> {
    const token = readSessionToken(socket.request.headers.cookie, this.cookie);
    if (token === null) return this.refuse('UNAUTHENTICATED');
    let session;
    try {
      session = await this.validator.validate(token);
    } catch {
      return this.refuse('SERVICE_UNAVAILABLE');
    }
    if (session === null) return this.refuse('UNAUTHENTICATED');
    let admitted: boolean;
    try {
      admitted = await this.registry.admit({ userId: session.userId, socketId: socket.id });
    } catch {
      return this.refuse('SERVICE_UNAVAILABLE');
    }
    if (!admitted) return this.refuse('TOO_MANY_CONNECTIONS');
    socket.data = { userId: session.userId, sessionId: session.sessionId };
    this.admitted.set(socket, { token, slot: { socketId: socket.id, userId: session.userId, sessionId: session.sessionId } });
    // The connection may close from now until `connection`; or it already closed while the stores were asked.
    socket.conn.once('close', () => this.abandon(socket));
    if (socket.conn.readyState !== 'open') this.abandon(socket);
    return undefined;
  }

  /** A handshake that will never become a connection: forget its token, give its slot back. Idempotent. */
  private abandon(socket: RealtimeSocket): void {
    const entry = this.admitted.get(socket);
    if (entry === undefined) return;
    this.admitted.delete(socket);
    this.registry.release(entry.slot).catch(() => undefined);
  }

  private refuse(code: Parameters<typeof handshakeRefusal>[0]): Error {
    this.log.info('realtime.handshake.refused', { code });
    return handshakeRefusal(code);
  }

  private accept(socket: RealtimeSocket): void {
    const connection: RealtimeConnection = { socketId: socket.id, userId: socket.data.userId, sessionId: socket.data.sessionId };
    this.sockets.set(socket.id, socket);
    // From here on `disconnect` cleans up (as before); `abandon` finds nothing for this socket any more.
    const admitted = this.admitted.get(socket);
    this.admitted.delete(socket);
    if (admitted !== undefined) this.tokens.set(socket.id, admitted.token);
    void socket.join([realtimeRooms.user(connection.userId), realtimeRooms.session(connection.sessionId)]);
    const limit = new CommandRateLimit(this.options.limits.commandBurst, this.options.limits.commandsPerSecond);
    socket.onAny((event: string, ...args: unknown[]) => void this.command(connection, limit, event, args));
    socket.on('disconnect', () => {
      this.sockets.delete(socket.id);
      this.tokens.delete(socket.id);
      this.registry.release(connection).catch(() => undefined);
      this.notify('disconnected', connection);
    });
    this.notify('connected', connection);
  }

  private notify(change: 'connected' | 'disconnected', connection: RealtimeConnection): void {
    for (const listener of this.hub.connectionListeners()) {
      Promise.resolve()
        .then(() => listener[change]?.(connection))
        .catch(() => this.log.warn('realtime.listener.failed', { change }));
    }
  }

  private async command(connection: RealtimeConnection, limit: CommandRateLimit, event: string, args: unknown[]): Promise<void> {
    const ack = args.at(-1);
    const allowed = limit.take();
    // A command without an ack callback is not answered and does nothing (every command has an ack).
    if (typeof ack !== 'function') return;
    const reply = (answer: RealtimeAck<unknown>) => (ack as (answer: RealtimeAck<unknown>) => void)(answer);
    const fail = (code: RealtimeErrorCode) => reply({ ok: false, code });
    if (!allowed) return fail('RATE_LIMITED');
    const handler = this.hub.handlerOf(event);
    if (handler === undefined || args.length !== 2) return fail('UNKNOWN_EVENT');
    const name = event as RealtimeCommandName;
    const request = REALTIME_COMMANDS[name].request.safeParse(args[0]);
    if (!request.success) return fail('INVALID_PAYLOAD');
    try {
      const data = REALTIME_COMMANDS[name].response.parse(await handler(request.data, connection));
      reply({ ok: true, data });
    } catch (error) {
      if (error instanceof RealtimeUnavailableError) return fail('UNAVAILABLE');
      this.log.error('realtime.command.failed', { command: name });
      fail('INTERNAL');
    }
  }

  /**
   * Validates every local socket's session again (sequentially: no burst on the stores). A session that has ended is
   * disconnected everywhere, as a revocation would; a store that cannot answer keeps the socket until the next round.
   */
  private async recheckSessions(): Promise<void> {
    const ended = new Set<string>();
    // A snapshot: sockets come and go while a validation is awaited.
    for (const socket of Array.from(this.sockets.values())) {
      const token = this.tokens.get(socket.id);
      const { sessionId } = socket.data;
      if (token === undefined || !socket.connected || ended.has(sessionId)) continue;
      const session = await this.validator.validate(token).catch(() => 'unknown' as const);
      if (session !== null) continue;
      ended.add(sessionId);
      this.hub.disconnectSessions([sessionId]);
    }
  }
}
