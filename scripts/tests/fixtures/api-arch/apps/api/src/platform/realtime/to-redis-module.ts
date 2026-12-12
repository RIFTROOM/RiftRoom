// VIOLATION api-redis-module-only-from-redis-or-infrastructure (B7): platform/realtime receives a broker, it does not activate Redis.
import { RedisModule } from '../redis/redis.module.js';
export const activation = RedisModule;
