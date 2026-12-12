import type { Redis } from 'ioredis';

/*
 * Per-account connection registry over all API instances (Stage 7.1, SECURITY "обмеження з'єднань на користувача"):
 * a sorted set `rt:conns:{userId}` of socket ids scored by their lease expiry (room time, ms). A crashed instance's
 * sockets simply expire; the key itself expires with its last lease (noeviction: every key has a TTL).
 */
const KEY_PREFIX = 'rt:conns:';

/** Drops expired leases, refuses beyond the limit, otherwise adds the socket — atomically. 1 = admitted. */
const ADMIT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 0 end
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[4])
redis.call('PEXPIREAT', KEYS[1], ARGV[2])
return 1
`;

/** Renews a lease only if the socket is still registered (XX), and the key's expiry with it. */
const RENEW = `
if redis.call('ZADD', KEYS[1], 'XX', 'CH', ARGV[1], ARGV[2]) == 0 and not redis.call('ZSCORE', KEYS[1], ARGV[2]) then return 0 end
local last = redis.call('ZRANGE', KEYS[1], -1, -1, 'WITHSCORES')
if last[2] then redis.call('PEXPIREAT', KEYS[1], last[2]) end
return 1
`;

export interface RegisteredConnection {
  readonly userId: string;
  readonly socketId: string;
}

export class ConnectionRegistry {
  constructor(
    private readonly redis: Redis,
    private readonly now: () => number,
    private readonly leaseMs: number,
    private readonly limit: number,
  ) {}

  /** Registers the socket if the account is under the limit. Rejects when Redis cannot answer (fail closed). */
  async admit({ userId, socketId }: RegisteredConnection): Promise<boolean> {
    const now = this.now();
    const admitted = await this.redis.eval(ADMIT, 1, KEY_PREFIX + userId, now, now + this.leaseMs, this.limit, socketId);
    return admitted === 1;
  }

  /** Renews the leases of this instance's sockets. Best effort: a failure here only shortens nothing until the next. */
  async renew(connections: readonly RegisteredConnection[]): Promise<void> {
    if (connections.length === 0) return;
    const expires = this.now() + this.leaseMs;
    const pipeline = this.redis.pipeline();
    for (const { userId, socketId } of connections) pipeline.eval(RENEW, 1, KEY_PREFIX + userId, expires, socketId);
    await pipeline.exec();
  }

  async release({ userId, socketId }: RegisteredConnection): Promise<void> {
    await this.redis.zrem(KEY_PREFIX + userId, socketId);
  }
}
