// VIOLATION api-prisma-only-in-database-or-infrastructure (B5): application code never touches Prisma.
import { Prisma } from '@prisma/client';
export const sql = Prisma.sql;
