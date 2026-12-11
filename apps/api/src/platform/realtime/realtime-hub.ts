import { Inject, Injectable } from '@nestjs/common';
import {
  REALTIME_COMMANDS,
  REALTIME_EVENTS,
  realtimeRooms,
  type RealtimeCommandName,
  type RealtimeCommandRequest,
  type RealtimeCommandResponse,
  type RealtimeEventName,
  type RealtimeEventPayload,
} from '@riftroom/contracts';
import type { Server } from 'socket.io';
import { ServerTime } from './server-time.js';

/** One authenticated socket, as the platform tells its listeners: who, through which session, and which socket. */
export interface RealtimeConnection {
  readonly socketId: string;
  readonly userId: string;
  readonly sessionId: string;
}

/** Told of every socket of THIS instance that joins (after the handshake) and leaves. Errors are logged, not thrown. */
export interface ConnectionListener {
  connected?(connection: RealtimeConnection): Promise<void> | void;
  disconnected?(connection: RealtimeConnection): Promise<void> | void;
}

/** Runs a command whose payload already passed its schema; resolves to the ack data. */
export type CommandHandler<E extends RealtimeCommandName> = (
  request: RealtimeCommandRequest<E>,
  connection: RealtimeConnection,
) => Promise<RealtimeCommandResponse<E>> | RealtimeCommandResponse<E>;

/** A handler that cannot answer because a store is down: the ack says UNAVAILABLE (retry later), not INTERNAL. */
export class RealtimeUnavailableError extends Error {
  override readonly name = 'RealtimeUnavailableError';

  constructor() {
    super('A store the command needs is unavailable');
  }
}

/**
 * The application-facing side of platform/realtime (ARCHITECTURE §9, port RealtimePublisher): the one place modules
 * and the platform reach sockets through. Exists without a server (tests, the moment before start-up): then nothing is
 * sent and nothing is disconnected — there is no socket on this instance yet. With the Redis adapter every broadcast
 * and every disconnect reaches the sockets of ALL instances.
 */
@Injectable()
export class RealtimeHub {
  private server: Server | null = null;
  private readonly listeners = new Set<ConnectionListener>();
  private readonly handlers = new Map<RealtimeCommandName, CommandHandler<RealtimeCommandName>>();

  constructor(@Inject(ServerTime) readonly time: ServerTime) {}

  /** The Socket.IO server of this instance (RealtimeGateway at start-up; null again at shutdown). */
  attach(server: Server | null): void {
    this.server = server;
  }

  onConnection(listener: ConnectionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  connectionListeners(): readonly ConnectionListener[] {
    return [...this.listeners];
  }

  /** Registers the handler of a client command. One handler per command: a second registration is a programming error. */
  handle<E extends RealtimeCommandName>(event: E, handler: CommandHandler<E>): void {
    if (this.handlers.has(event)) throw new Error(`A handler for "${event}" is already registered`);
    this.handlers.set(event, handler as unknown as CommandHandler<RealtimeCommandName>);
  }

  handlerOf(event: string): CommandHandler<RealtimeCommandName> | undefined {
    return Object.hasOwn(REALTIME_COMMANDS, event) ? this.handlers.get(event as RealtimeCommandName) : undefined;
  }

  /** Sends a server event to every socket of these accounts, on every instance. The payload is checked against its contract. */
  emitToUsers<E extends RealtimeEventName>(userIds: readonly string[], event: E, payload: RealtimeEventPayload<E>): void {
    const server = this.server;
    if (server === null || userIds.length === 0) return;
    const checked = REALTIME_EVENTS[event].parse(payload);
    server.to(userIds.map(realtimeRooms.user)).emit(event, checked);
  }

  /**
   * Ends every socket of these sessions on every instance (Stage 7.5, SECURITY §2: revoke → disconnectSockets in
   * `session:{id}`): first `session.ended` (a hint, so the client reads its session again instead of retrying blindly),
   * then the disconnect. A client that reconnects anyway is validated again at its handshake.
   */
  disconnectSessions(sessionIds: readonly string[]): void {
    const server = this.server;
    if (server === null || sessionIds.length === 0) return;
    const rooms = sessionIds.map(realtimeRooms.session);
    server.to(rooms).emit('session.ended', REALTIME_EVENTS['session.ended'].parse({}));
    server.in(rooms).disconnectSockets(true);
  }
}
