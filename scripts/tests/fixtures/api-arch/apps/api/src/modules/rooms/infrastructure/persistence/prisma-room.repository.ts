// ALLOWED (B5): a module's infrastructure adapter uses platform/database and @prisma/client.
import { Prisma } from '@prisma/client';
import { adapter } from '../../../../platform/database/prisma-client.js';
export const repository = { adapter, sql: Prisma.sql };
