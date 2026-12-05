// Violation against the real apps/api/prisma/schema only: auth navigates the foreign key of its credentials and
// sessions into users.users. (The fixture schema has no such field and no auth module — nothing to report.)
declare const prisma: any;

export const sessionOwners = () => prisma.session.findMany({ include: { fk_user: true } });
export const credentialOwner = (userId: string) => prisma.credential.findUnique({ where: { userId }, select: { fk_user: true } });
export const tokenOwner = (tokenHash: string) => prisma.emailToken.findUnique({ where: { tokenHash }, include: { fk_user: true } });
