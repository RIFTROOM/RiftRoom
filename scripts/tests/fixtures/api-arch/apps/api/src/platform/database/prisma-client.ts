// ALLOWED (B5): platform/database builds the client from the driver adapter and node-postgres.
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
export const adapter = new PrismaPg(new Pool());
