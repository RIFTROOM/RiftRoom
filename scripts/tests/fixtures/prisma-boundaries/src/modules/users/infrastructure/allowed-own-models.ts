// Allowed: the users module uses the models of users.prisma — delegates, client types, raw SQL on its schema.
import type { Prisma, User } from '../../../platform/database/generated/prisma/client.js';
import type { UserProfileModel } from '../../../platform/database/generated/prisma/models/UserProfile.js';

declare const prisma: any;

export async function own(where: Prisma.UserWhereInput): Promise<[User[], UserProfileModel | null, unknown]> {
  return [
    await prisma.client.user.findMany({ where }),
    await prisma['userProfile'].findUnique({ where: { userId: 'x' } }),
    await prisma.$queryRaw`SELECT count(*) FROM "users"."users" JOIN users.profiles USING (id)`,
  ];
}
