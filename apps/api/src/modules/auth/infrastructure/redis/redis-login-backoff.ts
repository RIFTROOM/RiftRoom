import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from '../../../../platform/redis/redis.service.js';
import type { LoginBackoff } from '../../application/ports/login-backoff.port.js';
import { loginCooldownSeconds } from '../../domain/login-backoff.js';
import { rateLimitKey } from './redis-rate-limiter.js';

const FAILURE_TTL_SECONDS = 15 * 60;
const COOLDOWNS = Array.from({ length: 9 }, (_, i) => loginCooldownSeconds(i + 1));

// One atomic update: keep the failure window fixed and never shorten a concurrent cooldown.
const RECORD_FAILURE = `
local count = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[1], 'NX')
local tier = math.min(count, #ARGV - 1)
local cooldown = tonumber(ARGV[tier + 1])
if cooldown > 0 and redis.call('PTTL', KEYS[2]) < cooldown * 1000 then
  redis.call('SET', KEYS[2], '1', 'EX', cooldown)
end
return count
`;

@Injectable()
export class RedisLoginBackoff implements LoginBackoff {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async remaining(subject: string): Promise<number> {
    const ttl = await this.redis.client.pttl(rateLimitKey('login-cooldown', subject));
    return ttl === -2 ? 0 : ttl === -1 ? 60 : Math.max(1, Math.ceil(ttl / 1000));
  }

  async failed(subject: string): Promise<void> {
    await this.redis.client.eval(
      RECORD_FAILURE,
      2,
      rateLimitKey('login-failures', subject),
      rateLimitKey('login-cooldown', subject),
      FAILURE_TTL_SECONDS,
      ...COOLDOWNS,
    );
  }
}
