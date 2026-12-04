// Generated code is Prisma's own and never scanned, even though it names every model.
declare const prisma: any;

export const all = () => [prisma.user.findMany(), prisma.message.findMany()];
