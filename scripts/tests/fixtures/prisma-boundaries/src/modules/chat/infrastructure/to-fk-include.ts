// Violation: chat navigates its own model's foreign-key relation into users (include and select).
declare const prisma: any;

export const withAuthors = () => prisma.message.findMany({ include: { fk_author: true } });
export const authorEmails = () => prisma.message.findMany({ select: { fk_author: { select: { email: true } } } });
