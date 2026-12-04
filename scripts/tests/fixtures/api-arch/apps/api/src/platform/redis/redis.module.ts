// ALLOWED (B7): RedisModule lives in platform/redis and uses the client built there.
import { client } from './redis-client.js';
export const RedisModule = { client };
