// ALLOWED (B5): DatabaseModule lives in platform/database and builds the client there.
import { adapter } from './prisma-client.js';
export const DatabaseModule = { adapter };
