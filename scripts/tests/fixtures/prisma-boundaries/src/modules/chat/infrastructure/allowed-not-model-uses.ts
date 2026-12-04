// Allowed: nothing here reaches a model of another module.
//   prisma.user.findMany() in a comment, /* tx.user.create() */ — comments are not code.
import type { Prisma } from '../../../platform/database/generated/prisma/client.js';

declare const prisma: any;
declare const request: { user: { id: string } };

export const notSql = ['users.module.js', 'see users.users in the docs', 'from users'];
export const ownModel = (args: Prisma.MessageFindManyArgs) => prisma.message.findMany(args);
export const notADelegate = request.user.id;
export const clientError = (error: unknown) => error instanceof (prisma.Prisma as typeof Prisma).PrismaClientKnownRequestError;
