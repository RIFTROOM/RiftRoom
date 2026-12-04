// VIOLATION api-redis-client-only-in-platform-or-adapters (B7): the shared kernel stays free of I/O libraries.
import { Redis } from 'ioredis';
export const client = Redis;
