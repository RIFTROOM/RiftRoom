// Violation against the real apps/api/prisma/schema only: users reaches auth's rows through the back-relations
// that Prisma requires for the auth foreign keys.
declare const prisma: any;

export const withSessions = (id: string) => prisma.user.findUnique({ where: { id }, include: { fk_auth_sessions: true } });
export const withoutPassword = () => prisma.user.findMany({ where: { fk_auth_credential: { is: null } } });
export const withTokens = (id: string) => prisma.user.findUnique({ where: { id }, select: { fk_auth_email_tokens: true } });
