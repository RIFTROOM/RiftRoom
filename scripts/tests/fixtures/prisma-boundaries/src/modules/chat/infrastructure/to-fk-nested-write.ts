// Violation: a nested write through the foreign-key relation, and a computed key naming it.
declare const prisma: any;

export const post = (id: string, authorId: string) =>
  prisma.message.create({ data: { id, kind: 'text', fk_author: { connect: { id: authorId } } } });
export const sneaky = () => prisma.message.findMany({ include: { ['fk_author']: true } });
