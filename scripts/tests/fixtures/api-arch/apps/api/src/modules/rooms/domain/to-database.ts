// VIOLATION api-prisma-only-in-database-or-infrastructure (B5): the domain never reaches platform/database.
import { adapter } from '../../../platform/database/prisma-client.js';
export const leaked = adapter;
