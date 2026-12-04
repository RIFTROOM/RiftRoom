// Violation: raw SQL on the users schema, quoted or not.
declare const prisma: any;

export const quoted = (id: string) => prisma.$queryRaw`SELECT email FROM "users"."users" WHERE id = ${id}::uuid`;
export const plain = () => prisma.$executeRawUnsafe('DELETE FROM users.users WHERE created_at < now()');
