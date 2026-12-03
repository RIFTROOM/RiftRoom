// VIOLATION api-redis-module-only-from-redis-or-infrastructure (B7, Stage 5.4): the health controller
// reaches Redis only through the readiness probe RedisModule registers, never through RedisService.
import { RedisModule } from '../redis/redis.module.js';
export const own = RedisModule;
