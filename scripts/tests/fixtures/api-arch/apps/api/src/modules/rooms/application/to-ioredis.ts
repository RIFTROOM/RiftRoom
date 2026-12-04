// VIOLATION api-redis-client-only-in-platform-or-adapters (B7): application code never touches ioredis.
import { Redis } from 'ioredis';
export const client = Redis;
