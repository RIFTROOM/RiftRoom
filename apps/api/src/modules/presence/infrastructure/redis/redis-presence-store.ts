import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from '../../../../platform/redis/redis.service.js';
import type { PresenceLease, PresenceStore } from '../../application/ports/presence-store.port.js';
import type { PresenceConnection } from '../../domain/presence.js';

/*
 * Presence in Redis (ARCHITECTURE §9.2: presence lives only in Redis):
 *
 * - `presence:conns:{userId}` — sorted set of the account's connections, scored by their lease expiry (room time, ms);
 *   the key expires with its last lease plus the grace period.
 * - `presence:online` — sorted set of the accounts that are online; the score is when the account must be looked at
 *   again (its latest lease + grace, or the end of the grace after its last socket closed). Membership IS the status.
 *   The key's TTL is pushed forward by every connect and heartbeat, so if every instance is gone it expires too
 *   (noeviction: every key has a TTL).
 *
 * Each step is one Lua script on the keys of one account (atomic); the sweep's ZREM decides which instance reports an
 * account offline — exactly one.
 */
const CONNS = (userId: string) => `presence:conns:${userId}`;
const ONLINE = 'presence:online';
/** Extra lifetime of `presence:online` beyond the latest lease + grace. */
const ONLINE_KEY_SLACK_MS = 60_000;

/** ARGV: leaseUntil, connectionId, userId, recheckAt (= leaseUntil + grace), onlineKeyTtlMs. 1 = became online. */
const CONNECT = `
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[2])
redis.call('PEXPIREAT', KEYS[1], ARGV[4])
local was = redis.call('ZSCORE', KEYS[2], ARGV[3])
redis.call('ZADD', KEYS[2], 'GT', ARGV[4], ARGV[3])
redis.call('PEXPIRE', KEYS[2], ARGV[5])
if was then return 0 end
return 1
`;

/** ARGV: connectionId, now, userId, offlineAt (= now + grace). */
const DISCONNECT = `
redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[2])
if redis.call('ZCARD', KEYS[1]) == 0 then
  redis.call('DEL', KEYS[1])
  redis.call('ZADD', KEYS[2], 'XX', ARGV[4], ARGV[3])
end
return 0
`;

/** ARGV: now, userId, graceMs. 1 = this call took the account offline. */
const SETTLE = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
local last = redis.call('ZRANGE', KEYS[1], -1, -1, 'WITHSCORES')
if last[2] then
  redis.call('ZADD', KEYS[2], 'XX', tonumber(last[2]) + tonumber(ARGV[3]), ARGV[2])
  return 0
end
local score = redis.call('ZSCORE', KEYS[2], ARGV[2])
if score and tonumber(score) > tonumber(ARGV[1]) then return 0 end
if redis.call('ZREM', KEYS[2], ARGV[2]) == 1 then
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
`;

@Injectable()
export class RedisPresenceStore implements PresenceStore {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async connect({ userId, connectionId }: PresenceConnection, { now, leaseUntil, graceMs }: PresenceLease): Promise<boolean> {
    const became = await this.redis.client.eval(CONNECT, 2, CONNS(userId), ONLINE, leaseUntil, connectionId, userId, leaseUntil + graceMs, onlineKeyTtl(now, leaseUntil, graceMs));
    return became === 1;
  }

  async renew(connections: readonly PresenceConnection[], { now, leaseUntil, graceMs }: PresenceLease): Promise<readonly string[]> {
    if (connections.length === 0) return [];
    const pipeline = this.redis.client.pipeline();
    for (const { userId, connectionId } of connections) {
      pipeline.eval(CONNECT, 2, CONNS(userId), ONLINE, leaseUntil, connectionId, userId, leaseUntil + graceMs, onlineKeyTtl(now, leaseUntil, graceMs));
    }
    const results = (await pipeline.exec()) ?? [];
    return [...new Set(connections.filter((_, i) => results[i]?.[0] === null && results[i]?.[1] === 1).map(({ userId }) => userId))];
  }

  async disconnect({ userId, connectionId }: PresenceConnection, now: number, graceMs: number): Promise<void> {
    await this.redis.client.eval(DISCONNECT, 2, CONNS(userId), ONLINE, connectionId, now, userId, now + graceMs);
  }

  async sweep(now: number, limit: number, graceMs: number): Promise<readonly string[]> {
    const due = await this.redis.client.zrangebyscore(ONLINE, '-inf', now, 'LIMIT', 0, limit);
    const offline: string[] = [];
    for (const userId of due) {
      if ((await this.redis.client.eval(SETTLE, 2, CONNS(userId), ONLINE, now, userId, graceMs)) === 1) offline.push(userId);
    }
    return offline;
  }

  async onlineAmong(userIds: readonly string[]): Promise<ReadonlySet<string>> {
    const scores = await this.redis.client.zmscore(ONLINE, ...userIds);
    return new Set(userIds.filter((_, i) => scores[i] !== null));
  }
}

/** `presence:online` must outlive its latest entry (lease + grace from now), plus slack. */
function onlineKeyTtl(now: number, leaseUntil: number, graceMs: number): number {
  return Math.max(1, Math.ceil(leaseUntil - now + graceMs)) + ONLINE_KEY_SLACK_MS;
}
