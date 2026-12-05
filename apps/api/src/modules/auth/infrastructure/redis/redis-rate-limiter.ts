import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from '../../../../platform/redis/redis.service.js';
import type { RateLimit, RateLimitDecision, RateLimiter } from '../../application/ports/rate-limiter.port.js';

/**
 * `ratelimit:{bucket}:{sha256 of the subject}` — never the e-mail or IP address itself. The bucket is a fixed name
 * from application/registration-limits.ts.
 */
export function rateLimitKey(bucket: string, subject: string): string {
  return `ratelimit:${bucket}:${createHash('sha256').update(subject, 'utf8').digest('hex')}`;
}

/**
 * Fixed-window RateLimiter over Redis (B7: through platform/redis, from infrastructure), shared by every API
 * instance. One atomic step per hit (RedisService.incrementWithTtl): the counter and its expiry are set together,
 * so a key can never be left without a TTL. Any Redis failure rejects (RegistrationService then refuses the request).
 */
@Injectable()
export class RedisRateLimiter implements RateLimiter {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async hit({ bucket, limit, windowSeconds }: RateLimit, subject: string): Promise<RateLimitDecision> {
    const { count, ttlSeconds } = await this.redis.incrementWithTtl(rateLimitKey(bucket, subject), windowSeconds);
    return count <= limit ? { allowed: true } : { allowed: false, retryAfterSeconds: ttlSeconds };
  }
}
