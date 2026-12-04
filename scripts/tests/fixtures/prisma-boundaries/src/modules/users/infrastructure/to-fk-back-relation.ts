// Violation: users reaches chat's rows through the back-relation — filter, count, property access, destructuring.
declare const prisma: any;

export const writers = () => prisma.user.findMany({ where: { fk_chat_messages: { some: {} } } });
export const counts = () => prisma.user.findMany({ select: { _count: { select: { fk_chat_messages: true } } } });
export const messagesOf = (row: any) => row.fk_chat_messages;
export const destructured = ({ fk_chat_messages }: any) => fk_chat_messages;
