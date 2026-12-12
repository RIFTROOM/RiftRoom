import { describe, expect, it } from 'vitest';
import {
  PresenceChangedEventSchema,
  REALTIME_COMMANDS,
  REALTIME_EVENTS,
  REALTIME_PATH,
  RealtimeHandshakeErrorSchema,
  realtimeAckSchema,
  realtimeRooms,
  TimePingResponseSchema,
} from '../src/index.js';

const USER = '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11';

describe('realtime contracts', () => {
  it('serves Socket.IO at /ws', () => {
    expect(REALTIME_PATH).toBe('/ws');
  });

  it('time.ping takes an empty payload and rejects anything more', () => {
    const { request } = REALTIME_COMMANDS['time.ping'];
    expect(request.safeParse({}).success).toBe(true);
    expect(request.safeParse({ clientTime: 1 }).success).toBe(false);
    expect(request.safeParse(null).success).toBe(false);
  });

  it('time.ping answers an integer epoch in milliseconds', () => {
    expect(TimePingResponseSchema.safeParse({ serverTime: 1_765_000_000_000 }).success).toBe(true);
    expect(TimePingResponseSchema.safeParse({ serverTime: 1.5 }).success).toBe(false);
    expect(TimePingResponseSchema.safeParse({ serverTime: -1 }).success).toBe(false);
  });

  it('the ack is either data or a known error code — nothing else', () => {
    const ack = realtimeAckSchema(TimePingResponseSchema);
    expect(ack.safeParse({ ok: true, data: { serverTime: 1 } }).success).toBe(true);
    expect(ack.safeParse({ ok: false, code: 'RATE_LIMITED' }).success).toBe(true);
    expect(ack.safeParse({ ok: false, code: 'NOPE' }).success).toBe(false);
    expect(ack.safeParse({ ok: false, code: 'INTERNAL', message: 'stack trace' }).success).toBe(false);
    expect(ack.safeParse({ ok: true, data: { serverTime: 1 }, extra: 1 }).success).toBe(false);
  });

  it('a handshake refusal carries only its code', () => {
    expect(RealtimeHandshakeErrorSchema.safeParse({ code: 'UNAUTHENTICATED' }).success).toBe(true);
    expect(RealtimeHandshakeErrorSchema.safeParse({ code: 'UNAUTHENTICATED', userId: USER }).success).toBe(false);
  });

  it('presence.changed names a user, a status and a time', () => {
    expect(PresenceChangedEventSchema.safeParse({ userId: USER, status: 'online', at: 1 }).success).toBe(true);
    expect(PresenceChangedEventSchema.safeParse({ userId: USER, status: 'away', at: 1 }).success).toBe(false);
    expect(PresenceChangedEventSchema.safeParse({ userId: 'not-a-uuid', status: 'online', at: 1 }).success).toBe(false);
  });

  it('session.ended carries nothing', () => {
    expect(REALTIME_EVENTS['session.ended'].safeParse({}).success).toBe(true);
    expect(REALTIME_EVENTS['session.ended'].safeParse({ sessionId: USER }).success).toBe(false);
  });

  it('rooms are named by the server only, from ids', () => {
    expect(realtimeRooms.user(USER)).toBe(`user:${USER}`);
    expect(realtimeRooms.session(USER)).toBe(`session:${USER}`);
  });
});
