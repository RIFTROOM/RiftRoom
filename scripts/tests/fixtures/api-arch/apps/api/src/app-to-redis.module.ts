// VIOLATION api-redis-module-only-from-redis-or-infrastructure (B7, Stage 5.4): the composition root does
// not activate Redis itself; only a module's infrastructure that needs it does.
import { RedisModule } from './platform/redis/redis.module.js';
export const AppModule = { imports: [RedisModule] };
