import { AUTH_ROUTES } from '@riftroom/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RealtimeHub } from '../../src/platform/realtime/realtime-hub.js';
import { redisTimeMs } from '../../src/platform/realtime/server-time.js';
import { connect, connected, PASSWORD, sha256, settlesWithin, startCluster, type Cluster, type TestSocket } from './api-cluster.js';

/*
 * Stage 7.1 / 7.3 / 7.5 end to end on TWO real API instances (A, B) sharing one PostgreSQL 18 and one Redis 8
 * (Testcontainers): the WebSocket handshake (cookie session + Origin), rooms, typed acks and limits, room time from
 * Redis TIME, and revocation — sign-out, ending another session, password reset — disconnecting the sockets of exactly
 * the revoked sessions on BOTH instances. Nothing is mocked; Socket.IO clients connect over real WebSockets.
 */
const RECHECK_MS = 800;
let cluster: Cluster;
let A = '';
let B = '';
const open: TestSocket[] = [];

beforeAll(async () => {
  cluster = await startCluster({ instances: 2, limits: { maxConnectionsPerUser: 4, sessionRecheckMs: RECHECK_MS, commandBurst: 5, commandsPerSecond: 1 } });
  [A, B] = cluster.apis.map(({ url }) => url) as [string, string];
});

afterAll(async () => {
  for (const client of open) client.close();
  await cluster?.stop();
});

const track = (client: TestSocket) => (open.push(client), client);
const socketOn = async (base: string, cookie: string) => track(await connected(base, cookie));

describe('handshake (7.1)', () => {
  it('a verified session from an allowlisted Origin connects; time.ping answers through the typed ack', async () => {
    const { email } = await cluster.account('rt.handshake');
    const { cookie } = await cluster.signIn(email);
    const client = await socketOn(A, cookie);
    const ack = await client.command<{ serverTime: number }>('time.ping');
    expect(ack.ok).toBe(true);
    client.close();
  });

  it('no cookie, an unknown token or an unverified account: UNAUTHENTICATED', async () => {
    expect(await connect(A)).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
    expect(await connect(B, { cookie: '__Host-rr_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' })).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
    const { email } = await cluster.account('rt.unverified', { verified: false });
    const answer = await cluster.request(A, 'POST', AUTH_ROUTES.login, { body: { email, password: PASSWORD } });
    const cookie = answer.headers.get('set-cookie')?.split(';')[0];
    if (cookie) expect(await connect(A, { cookie })).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
  });

  it('a foreign Origin or none is refused before the upgrade — even with a valid session', async () => {
    const { email } = await cluster.account('rt.origin');
    const { cookie } = await cluster.signIn(email);
    for (const origin of ['http://evil.example', 'http://localhost:5173.evil.example', 'null', null]) {
      const result = await connect(A, { cookie, origin });
      expect(result.ok, `origin ${String(origin)}`).toBe(false);
      // Refused at the HTTP upgrade: no Socket.IO handshake answer, so no code reaches the page.
      expect(result.ok ? undefined : result.code).toBeUndefined();
    }
  });

  it('only the websocket transport exists: a long-polling handshake gets no session', async () => {
    const response = await fetch(`${A}/ws/?EIO=4&transport=polling`, { headers: { origin: 'http://localhost:5173' } });
    expect(response.status).toBe(400);
  });

  it('the connection limit per account holds over both instances', async () => {
    const { email } = await cluster.account('rt.limit');
    const { cookie } = await cluster.signIn(email);
    const first = [await socketOn(A, cookie), await socketOn(B, cookie), await socketOn(A, cookie), await socketOn(B, cookie)];
    expect(await connect(B, { cookie })).toMatchObject({ ok: false, code: 'TOO_MANY_CONNECTIONS' });
    first[0]!.close();
    await first[0]!.disconnected;
    await expect.poll(async () => (await connect(B, { cookie })).ok, { timeout: 5_000 }).toBe(true);
  });
});

describe('commands (7.1)', () => {
  it('a wrong payload, an unknown event and a flood get their codes — nothing else is told', async () => {
    const { email } = await cluster.account('rt.commands');
    const { cookie } = await cluster.signIn(email);
    const client = await socketOn(B, cookie);
    expect(await client.command('time.ping', { clientTime: 1 })).toEqual({ ok: false, code: 'INVALID_PAYLOAD' });
    expect(await client.command('rooms.join', {})).toEqual({ ok: false, code: 'UNKNOWN_EVENT' });
    const burst = await Promise.all(Array.from({ length: 8 }, () => client.command('time.ping')));
    expect(burst.filter((ack) => !ack.ok && ack.code === 'RATE_LIMITED').length).toBeGreaterThan(0);
    expect(client.socket.connected).toBe(true);
  });

  it('a frame over 64 KiB closes the socket', async () => {
    const { email } = await cluster.account('rt.frame');
    const { cookie } = await cluster.signIn(email);
    const client = await socketOn(A, cookie);
    client.socket.emit('time.ping', { padding: 'x'.repeat(70 * 1024) }, () => undefined);
    expect(await settlesWithin(client.disconnected, 5_000)).toBe(true);
  });
});

describe('room time (7.3)', () => {
  it('both instances answer Redis TIME within a few milliseconds of each other', async () => {
    // Calibrated soon after start, although Redis was still connecting when the application booted.
    for (const { app } of cluster.apis) await expect.poll(() => app.get(RealtimeHub).time.calibrated, { timeout: 5_000 }).toBe(true);
    const { email } = await cluster.account('rt.clock');
    const { cookie } = await cluster.signIn(email);
    const [onA, onB] = [await socketOn(A, cookie), await socketOn(B, cookie)];
    for (const client of [onA, onB]) {
      const before = redisTimeMs(await cluster.redis.time());
      const ack = await client.command<{ serverTime: number }>('time.ping');
      const after = redisTimeMs(await cluster.redis.time());
      expect(ack.ok).toBe(true);
      if (!ack.ok) return;
      expect(Number.isInteger(ack.data.serverTime)).toBe(true);
      expect(ack.data.serverTime).toBeGreaterThanOrEqual(Math.floor(before) - 25);
      expect(ack.data.serverTime).toBeLessThanOrEqual(Math.ceil(after) + 25);
    }
  });
});

describe('rooms and broadcast between instances (7.1)', () => {
  it('a server event for a user reaches that user on both instances, and nobody else', async () => {
    const [one, two] = [await cluster.account('rt.room.one'), await cluster.account('rt.room.two')];
    const [s1, s2] = [await cluster.signIn(one.email), await cluster.signIn(two.email)];
    const [oneOnA, oneOnB, twoOnB] = [await socketOn(A, s1.cookie), await socketOn(B, s1.cookie), await socketOn(B, s2.cookie)];
    const payload = { userId: two.userId, status: 'online' as const, at: 1 };
    cluster.apis[0]!.app.get(RealtimeHub).emitToUsers([one.userId], 'presence.changed', payload);
    for (const client of [oneOnA, oneOnB]) {
      await expect.poll(() => client.events.filter(({ name }) => name === 'presence.changed').length, { timeout: 5_000 }).toBe(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(twoOnB.events.filter(({ name }) => name === 'presence.changed')).toEqual([]);
  });
});

describe('revocation disconnects sockets on every instance (7.5)', () => {
  it('ending another session (on B) disconnects its sockets on A and B; the caller session stays', async () => {
    const { email } = await cluster.account('rt.revoke');
    const [kept, ended] = [await cluster.signIn(email), await cluster.signIn(email, PASSWORD, B)];
    const [endedOnA, endedOnB, keptOnA, keptOnB] = [
      await socketOn(A, ended.cookie),
      await socketOn(B, ended.cookie),
      await socketOn(A, kept.cookie),
      await socketOn(B, kept.cookie),
    ];
    expect((await cluster.request(B, 'POST', AUTH_ROUTES.revokeSession, { cookie: kept.cookie, body: { sessionId: ended.sessionId } })).status).toBe(204);

    expect(await endedOnA.disconnected).toBe('io server disconnect');
    expect(await endedOnB.disconnected).toBe('io server disconnect');
    expect(endedOnA.events.map(({ name }) => name)).toContain('session.ended');
    expect(keptOnA.socket.connected && keptOnB.socket.connected).toBe(true);
    expect((await keptOnA.command('time.ping')).ok).toBe(true);
    expect((await keptOnB.command('time.ping')).ok).toBe(true);
    // Reconnecting checks the session again.
    expect(await connect(A, { cookie: ended.cookie })).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
  });

  it('sign-out on A disconnects that session on B — and only that session', async () => {
    const { email } = await cluster.account('rt.logout');
    const [leaving, staying] = [await cluster.signIn(email), await cluster.signIn(email)];
    const [leavingOnB, stayingOnB] = [await socketOn(B, leaving.cookie), await socketOn(B, staying.cookie)];
    const answer = await cluster.request(A, 'POST', AUTH_ROUTES.logout, { cookie: leaving.cookie });
    expect(answer.status).toBe(204);
    expect(await leavingOnB.disconnected).toBe('io server disconnect');
    expect(stayingOnB.socket.connected).toBe(true);
    expect(await connect(B, { cookie: leaving.cookie })).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
  });

  it('a password reset ends every session of the account — their sockets on both instances; other accounts stay', async () => {
    const [{ email }, other] = [await cluster.account('rt.reset'), await cluster.account('rt.reset.other')];
    const [s1, s2, so] = [await cluster.signIn(email), await cluster.signIn(email, PASSWORD, B), await cluster.signIn(other.email)];
    const [onA, onB, otherOnA] = [await socketOn(A, s1.cookie), await socketOn(B, s2.cookie), await socketOn(A, so.cookie)];
    expect((await cluster.request(B, 'POST', AUTH_ROUTES.forgotPassword, { body: { email } })).status).toBe(202);
    const token = await cluster.mailLink(email, '/reset-password', 1);
    expect((await cluster.request(A, 'POST', AUTH_ROUTES.resetPassword, { body: { token, password: 'зовсім новий пароль 2026' } })).status).toBe(200);
    expect(await onA.disconnected).toBe('io server disconnect');
    expect(await onB.disconnected).toBe('io server disconnect');
    expect(otherOnA.socket.connected).toBe(true);
    for (const { cookie } of [s1, s2]) expect(await connect(A, { cookie })).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
  });

  it('backstop: a session ended without a broadcast is disconnected by the periodic recheck', async () => {
    const { email } = await cluster.account('rt.recheck');
    const { cookie, token, sessionId } = await cluster.signIn(email);
    const client = await socketOn(A, cookie);
    // Revoked behind the API's back (no disconnect broadcast): the database row and the cache mark, as a revocation writes them.
    await cluster.redis.set(`session:${sha256(token)}`, 'revoked', 'EX', 600);
    await cluster.sql.$executeRaw`UPDATE auth.sessions SET revoked_at = now() WHERE id = ${sessionId}::uuid`;
    expect(await settlesWithin(client.disconnected, RECHECK_MS * 4)).toBe(true);
  });
});

describe('logs', () => {
  it('no token, cookie or link token reaches a log line', () => {
    const all = cluster.logs.join('\n');
    for (const secret of cluster.secrets) expect(all.includes(secret)).toBe(false);
    expect(all).toContain('realtime.handshake.refused');
  });
});
