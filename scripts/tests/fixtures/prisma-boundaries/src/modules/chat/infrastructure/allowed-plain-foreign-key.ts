// Allowed: chat writes and filters by the plain foreign-key column; fk_author in a comment is not code.
declare const prisma: any;

export const post = (id: string, authorId: string) => prisma.message.create({ data: { id, kind: 'text', authorId } });
export const byAuthor = (authorId: string) => prisma.message.findMany({ where: { authorId } });
export const notTheField = ['fk_author_note', 'my fk_author'];
