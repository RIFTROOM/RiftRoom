import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PRESENCE_FACADE, type PresenceFacade } from '../../src/modules/presence/index.js';
import { PRESENCE_AUDIENCE } from '../../src/modules/presence/application/ports/presence-audience.port.js';
import { PRESENCE_POLICY } from '../../src/modules/presence/application/ports/presence-time.port.js';
import { connected, settlesWithin, startCluster, type Cluster, type TestSocket } from './api-cluster.js';

/*
 * Stage 7.4 end to end on TWO API instances sharing one Redis and PostgreSQL (Testcontainers): online/offline by real
 * authenticated sockets, the offline grace period (a reload — close and reopen, even on the other instance — is not an
 * offline), `presence.changed` delivered across instances, and a dead instance's connection expiring with its lease.
 *
 * Friendship does not exist before Stage 9, so the audience port is replaced here by a fixed test audience ("watcher
 * sees subject"); the production binding answers nobody (unit test). Timers are shortened; nothing else differs.
 */
const POLICY = { offlineGraceMs: 1_500, leaseMs: 3_000, heartbeatMs: 1_000, sweepMs: 200 };
const audience = new Map<string, string[]>();
let cluster: Cluster;
let A = '';
let B = '';
const open: TestSocket[] = [];

beforeAll(async () => {
  cluster = await startCluster({
    instances: 2,
    overrides: [
      [PRESENCE_POLICY, POLICY],
      [PRESENCE_AUDIENCE, { audienceOf: (userId: string) => Promise.resolve(audience.get(userId) ?? []) }],
    ],
  });
  [A, B] = cluster.apis.map(({ url }) => url) as [string, string];
});

afterAll(async () => {
  for (const client of open) client.close();
  await cluster?.stop();
});

const facade = (i = 0) => cluster.apis[i]!.app.get<PresenceFacade>(PRESENCE_FACADE);
const online = async (userId: string, i = 0) => (await facade(i).isOnline([userId])).get(userId);
const changes = (client: TestSocket, userId: string) =>
  client.events.filter(({ name, payload }) => name === 'presence.changed' && (payload as { userId: string }).userId === userId).map(({ payload }) => (payload as { status: string }).status);

async function pair(name: string) {
  const [subject, watcher] = [await cluster.account(`${name}.subject`), await cluster.account(`${name}.watcher`)];
  audience.set(subject.userId, [watcher.userId]);
  const [s, w] = [await cluster.signIn(subject.email), await cluster.signIn(watcher.email)];
  const watching = await connected(A, w.cookie);
  open.push(watching);
  return { subject, cookie: s.cookie, watching };
}

describe('presence (7.4)', () => {
  it('online when the first socket opens — told to the audience on the other instance; offline only after the grace', async () => {
    const { subject, cookie, watching } = await pair('pr.basic');
    expect(await online(subject.userId)).toBe(false);
    const socket = await connected(B, cookie);
    await expect.poll(() => changes(watching, subject.userId), { timeout: 5_000 }).toEqual(['online']);
    expect(await online(subject.userId, 0)).toBe(true);
    expect(await online(subject.userId, 1)).toBe(true);

    const closedAt = Date.now();
    socket.close();
    await new Promise((resolve) => setTimeout(resolve, POLICY.offlineGraceMs / 2));
    expect(await online(subject.userId)).toBe(true); // still within the grace
    await expect.poll(() => changes(watching, subject.userId), { timeout: 10_000 }).toEqual(['online', 'offline']);
    expect(Date.now() - closedAt).toBeGreaterThanOrEqual(POLICY.offlineGraceMs - 100);
    expect(await online(subject.userId, 1)).toBe(false);
  });

  it('a reload — the socket closes and a new one opens on the OTHER instance — does not flicker', async () => {
    const { subject, cookie, watching } = await pair('pr.reload');
    const first = await connected(A, cookie);
    await expect.poll(() => changes(watching, subject.userId), { timeout: 5_000 }).toEqual(['online']);
    first.close();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const second = await connected(B, cookie);
    open.push(second);
    await new Promise((resolve) => setTimeout(resolve, POLICY.offlineGraceMs * 2));
    expect(changes(watching, subject.userId)).toEqual(['online']);
    expect(await online(subject.userId)).toBe(true);
  });

  it('two tabs: closing one keeps the account online', async () => {
    const { subject, cookie, watching } = await pair('pr.tabs');
    const [one, two] = [await connected(A, cookie), await connected(B, cookie)];
    open.push(two);
    await expect.poll(() => changes(watching, subject.userId), { timeout: 5_000 }).toEqual(['online']);
    one.close();
    await new Promise((resolve) => setTimeout(resolve, POLICY.offlineGraceMs * 2));
    expect(changes(watching, subject.userId)).toEqual(['online']);
  });

  it('a connection of a dead instance expires with its lease, then the grace — exactly one offline is told', async () => {
    const { subject, watching } = await pair('pr.crash');
    // A connection registered by an instance that then vanished: no disconnect, no heartbeat.
    const now = Number((await cluster.redis.time())[0]) * 1000;
    await cluster.redis.zadd(`presence:conns:${subject.userId}`, now + 500, 'ghost-socket');
    await cluster.redis.pexpire(`presence:conns:${subject.userId}`, 60_000);
    await cluster.redis.zadd('presence:online', now + 500 + POLICY.offlineGraceMs, subject.userId);
    expect(await online(subject.userId)).toBe(true);
    await expect.poll(() => changes(watching, subject.userId), { timeout: 10_000 }).toEqual(['offline']);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(changes(watching, subject.userId)).toEqual(['offline']);
  });

  it('heartbeats keep a long-lived connection online beyond its first lease', async () => {
    const { subject, cookie, watching } = await pair('pr.heartbeat');
    const socket = await connected(A, cookie);
    open.push(socket);
    await expect.poll(() => changes(watching, subject.userId), { timeout: 5_000 }).toEqual(['online']);
    await new Promise((resolve) => setTimeout(resolve, POLICY.leaseMs + POLICY.offlineGraceMs + 1_000));
    expect(changes(watching, subject.userId)).toEqual(['online']);
    expect(await online(subject.userId)).toBe(true);
  });

  it('sign-out disconnects the socket; the account goes offline after the grace', async () => {
    const { subject, cookie, watching } = await pair('pr.logout');
    const socket = await connected(B, cookie);
    await expect.poll(() => changes(watching, subject.userId), { timeout: 5_000 }).toEqual(['online']);
    expect((await cluster.request(A, 'POST', '/api/auth/logout', { cookie })).status).toBe(204);
    expect(await settlesWithin(socket.disconnected, 5_000)).toBe(true);
    await expect.poll(() => changes(watching, subject.userId), { timeout: 10_000 }).toEqual(['online', 'offline']);
  });

  it('every presence key has a TTL (noeviction)', async () => {
    const keys = await cluster.redis.keys('presence:*');
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(await cluster.redis.pttl(key), key).toBeGreaterThan(0);
    for (const key of await cluster.redis.keys('rt:conns:*')) expect(await cluster.redis.pttl(key), key).toBeGreaterThan(0);
  });
});
