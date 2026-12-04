// ALLOWED (B7): platform/redis builds the ioredis client.
import { Redis } from 'ioredis';
export const client = new Redis();
