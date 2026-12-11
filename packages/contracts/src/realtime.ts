import { z } from 'zod';

/*
 * Realtime (Stage 7, ARCHITECTURE §9): one Socket.IO connection per tab at `REALTIME_PATH`, transport `websocket` only.
 *
 * - Handshake: the session cookie of the same origin plus a strict Origin allowlist. A refused handshake reaches the
 *   client as `connect_error` whose `data` is `RealtimeHandshakeError` (a foreign Origin is refused before the upgrade,
 *   without any body: the page that tried is not ours).
 * - Client → server: every event is a command with an ack `{ ok: true, data } | { ok: false, code }`; the payload is
 *   validated by the schema below (unknown fields rejected), and every socket has a rate limit.
 * - Server → client: events of the server only. The server joins a socket to `user:{userId}` and `session:{sessionId}`;
 *   a client never chooses a room.
 */

/** The Socket.IO path of the API (same origin as `/api`). */
export const REALTIME_PATH = '/ws';

/** Largest frame the server accepts (`maxHttpBufferSize`, SECURITY §5). */
export const REALTIME_MAX_PAYLOAD_BYTES = 64 * 1024;

/** Why the server refused a command. */
export const RealtimeErrorCodeSchema = z.enum([
  /** The payload does not match the event's schema. */
  'INVALID_PAYLOAD',
  /** The event is not a command the server knows. */
  'UNKNOWN_EVENT',
  /** Too many commands from this socket: the command was dropped, nothing changed. */
  'RATE_LIMITED',
  /** A store the command needs is unavailable; retry later. */
  'UNAVAILABLE',
  /** Anything else; nothing more is told. */
  'INTERNAL',
]);
export type RealtimeErrorCode = z.infer<typeof RealtimeErrorCodeSchema>;

/** Why the server refused the handshake (`connect_error.data.code`). */
export const RealtimeHandshakeErrorCodeSchema = z.enum([
  /** No valid session cookie (none, unknown, expired, revoked, unverified account): sign in again. */
  'UNAUTHENTICATED',
  /** The session could not be checked (a store is down): try again later. */
  'SERVICE_UNAVAILABLE',
  /** The account has too many open connections. */
  'TOO_MANY_CONNECTIONS',
]);
export type RealtimeHandshakeErrorCode = z.infer<typeof RealtimeHandshakeErrorCodeSchema>;

export const RealtimeHandshakeErrorSchema = z.object({ code: RealtimeHandshakeErrorCodeSchema }).strict();
export type RealtimeHandshakeError = z.infer<typeof RealtimeHandshakeErrorSchema>;

/** The answer to every command. */
export type RealtimeAck<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly code: RealtimeErrorCode };

/** The ack schema for a command whose data is `data`. */
export function realtimeAckSchema<T extends z.ZodType>(data: T) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), data }).strict(),
    z.object({ ok: z.literal(false), code: RealtimeErrorCodeSchema }).strict(),
  ]);
}

/** Milliseconds since the Unix epoch. */
const EpochMs = z.number().int().nonnegative();

/**
 * `time.ping` (Stage 7.3): the server's room time — its own clock corrected by its offset to Redis `TIME`, the same
 * on every instance. The client keeps the sample with the smallest round trip (ServerClock). Empty payload.
 */
export const TimePingRequestSchema = z.object({}).strict();
export const TimePingResponseSchema = z.object({ serverTime: EpochMs }).strict();
export type TimePingResponse = z.infer<typeof TimePingResponseSchema>;

/** The commands a client may send: event name → payload and ack data. */
export const REALTIME_COMMANDS = Object.freeze({
  'time.ping': { request: TimePingRequestSchema, response: TimePingResponseSchema },
});
export type RealtimeCommandName = keyof typeof REALTIME_COMMANDS;
export type RealtimeCommandRequest<E extends RealtimeCommandName> = z.infer<(typeof REALTIME_COMMANDS)[E]['request']>;
export type RealtimeCommandResponse<E extends RealtimeCommandName> = z.infer<(typeof REALTIME_COMMANDS)[E]['response']>;

/** Online status (Stage 7.4). `offline` comes only after a grace period, so a reload does not flicker. */
export const PresenceStatusSchema = z.enum(['online', 'offline']);
export type PresenceStatus = z.infer<typeof PresenceStatusSchema>;

/** `presence.changed` — to the people allowed to see it (friends, from Stage 9; nobody before). */
export const PresenceChangedEventSchema = z.object({ userId: z.uuid(), status: PresenceStatusSchema, at: EpochMs }).strict();
export type PresenceChangedEvent = z.infer<typeof PresenceChangedEventSchema>;

/**
 * `session.ended` — this socket's session was revoked (sign-out, revoked from another device, password reset). Sent
 * just before the server disconnects the socket; carries nothing. The client asks Auth to read the session again.
 */
export const SessionEndedEventSchema = z.object({}).strict();
export type SessionEndedEvent = z.infer<typeof SessionEndedEventSchema>;

/** The events the server sends: event name → payload. */
export const REALTIME_EVENTS = Object.freeze({
  'presence.changed': PresenceChangedEventSchema,
  'session.ended': SessionEndedEventSchema,
});
export type RealtimeEventName = keyof typeof REALTIME_EVENTS;
export type RealtimeEventPayload<E extends RealtimeEventName> = z.infer<(typeof REALTIME_EVENTS)[E]>;

/** Rooms the server joins a socket to at the handshake. */
export const realtimeRooms = Object.freeze({
  user: (userId: string) => `user:${userId}`,
  session: (sessionId: string) => `session:${sessionId}`,
});
