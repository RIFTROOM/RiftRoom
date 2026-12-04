// VIOLATION api-redis-client-only-in-platform-or-adapters (B7): start-up code does not open Redis connections.
import { Redis } from 'ioredis';
export const client = new Redis();
