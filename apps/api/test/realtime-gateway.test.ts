import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { RealtimeGateway } from '../src/platform/realtime/realtime-gateway.js';
import { RealtimeHub } from '../src/platform/realtime/realtime-hub.js';
import { DEFAULT_REALTIME_LIMITS } from '../src/platform/realtime/realtime-limits.js';
import { ServerTime } from '../src/platform/realtime/server-time.js';

/*
 * The handshake's temporary state in RealtimeGateway (Stage 7.1/7.5): a handshake that passed takes a slot in the
 * per-account connection limit (Redis) and keeps the session token for the periodic recheck. socket.io drops a socket
 * whose connection closed before `connection` without any `disconnect` — so the gateway must clean that up itself,
 * at once; a completed socket is cleaned up by `disconnect`, as before. Fakes only: the stores and socket.io are
 * replaced by what these paths touch (the real ones run in test/containers/realtime.int.test.ts).
 */
const USER = '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a';
const SESSION = '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11';

/** The Redis commands the connection limit sends: admit (EVAL) and release (ZREM). */
function fakeRedis() {
  const admitted: string[] = [];
  const released: string[] = [];
  return {
    admitted,
    released,
    eval: (_script: string, _keys: number, _key: string, _now: number, _until: number, _limit: number, socketId: string) => {
      admitted.push(socketId);
      return Promise.resolve(1);
    },
    zrem: (_key: string, socketId: string) => {
      released.push(socketId);
      return Promise.resolve(1);
    },
  };
}

/** What the gateway touches on a socket.io socket: its engine connection, the request, join/onAny/on. */
function fakeSocket(id: string) {
  const conn = Object.assign(new EventEmitter(), { readyState: 'open' as string });
  const handlers = new Map<string, () => void>();
  const socket = {
    id,
    conn,
    connected: true,
    data: {} as Record<string, unknown>,
    request: { headers: { cookie: 'rr_session=a-session-token' } },
    join: () => Promise.resolve(),
    onAny: () => undefined,
    on: (event: string, handler: () => void) => void handlers.set(event, handler),
  };
  return {
    socket,
    /** The client's connection closes (engine.io `close`), as when the browser leaves. */
    close: () => {
      conn.readyState = 'closed';
      conn.emit('close', 'transport close');
    },
    /** socket.io's own `disconnect` (only for a socket that reached `connection`). */
    disconnect: () => handlers.get('disconnect')?.(),
  };
}

/** Lets the released slot's promise settle. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup(validate: () => Promise<unknown> = () => Promise.resolve({ userId: USER, sessionId: SESSION })) {
  const redis = fakeRedis();
  const hub = new RealtimeHub(new ServerTime(() => 1_000_000));
  const log = { info: () => undefined, warn: () => undefined, error: () => undefined };
  const gateway = new RealtimeGateway(
    {} as never,
    hub,
    { validate } as never,
    { name: 'rr_session', secure: false },
    { commands: redis, publisher: {}, subscriber: {} } as never,
    { allowedOrigins: [], limits: DEFAULT_REALTIME_LIMITS },
    log as never,
  );
  // The private handshake steps, as socket.io calls them: the middleware, then (if still open) `connection`.
  const internals = gateway as unknown as {
    authenticate(socket: unknown): Promise<Error | undefined>;
    accept(socket: unknown): void;
    tokens: Map<string, string>;
    sockets: Map<string, unknown>;
    admitted: WeakMap<object, unknown>;
  };
  return { redis, internals };
}

describe('RealtimeGateway — the temporary state of a handshake', () => {
  it('the client leaves after the handshake passed, before `connection`: its slot is released at once, its token forgotten', async () => {
    const { redis, internals } = setup();
    const { socket, close } = fakeSocket('s-left');
    expect(await internals.authenticate(socket)).toBeUndefined();
    expect(redis.admitted).toEqual(['s-left']);
    expect(internals.admitted.has(socket)).toBe(true);

    close(); // socket.io will now drop the socket: no `connection`, no `disconnect`
    await flush();
    expect(redis.released).toEqual(['s-left']);
    expect(internals.admitted.has(socket)).toBe(false);
    expect(internals.tokens.size).toBe(0);
    expect(internals.sockets.size).toBe(0);

    close(); // idempotent
    await flush();
    expect(redis.released).toEqual(['s-left']);
  });

  it('the connection closed while the stores were being asked: released right after the admission', async () => {
    const { socket, close } = fakeSocket('s-gone');
    const { redis, internals } = setup(() => {
      close(); // during validation: the `close` event fired before any listener was there
      return Promise.resolve({ userId: USER, sessionId: SESSION });
    });
    expect(await internals.authenticate(socket)).toBeUndefined();
    await flush();
    expect(redis.admitted).toEqual(['s-gone']);
    expect(redis.released).toEqual(['s-gone']);
    expect(internals.admitted.has(socket)).toBe(false);
    expect(internals.tokens.size).toBe(0);
  });

  it('a completed socket: `connection` takes over the token; its connection closing does not release twice; `disconnect` cleans up as before', async () => {
    const { redis, internals } = setup();
    const { socket, close, disconnect } = fakeSocket('s-done');
    await internals.authenticate(socket);
    internals.accept(socket);
    expect(internals.admitted.has(socket)).toBe(false);
    expect([...internals.tokens.keys()]).toEqual(['s-done']);
    expect([...internals.sockets.keys()]).toEqual(['s-done']);

    close();
    disconnect();
    await flush();
    expect(redis.released).toEqual(['s-done']); // once: by `disconnect`, not by the closed handshake
    expect(internals.tokens.size).toBe(0);
    expect(internals.sockets.size).toBe(0);
  });

  it('a refused handshake takes no slot and keeps nothing', async () => {
    const { redis, internals } = setup(() => Promise.resolve(null));
    const { socket } = fakeSocket('s-refused');
    const refusal = await internals.authenticate(socket);
    expect(refusal?.message).toBe('UNAUTHENTICATED');
    expect(redis.admitted).toEqual([]);
    expect(internals.admitted.has(socket)).toBe(false);
    expect(internals.tokens.size).toBe(0);
  });
});
