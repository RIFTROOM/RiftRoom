// ALLOWED (B7): a module's infrastructure activates Redis by importing RedisModule.
import { RedisModule } from '../../../platform/redis/redis.module.js';
export const RoomsCacheModule = { imports: [RedisModule] };
